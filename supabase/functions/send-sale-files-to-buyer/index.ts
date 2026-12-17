import {englishStored} from './english-pdf.ts';
import {signature,signatureHtml,englishText,englishName} from './language.ts';
// BSD CRM - send-sale-files-to-buyer Edge Function
//
// 30.08.2026: נוצר לפי הנחיה מפורשת - מנגנון הרשאות קשיח (לא רק אזהרת
// ממשק) לשליחת קבצים מ"תיק המכירה" (business_sale_files) לקונים.
//
// למה פונקציה נפרדת ולא הרחבה של send-match-summary הקיים: send-match-summary
// משמש כבר במקומות אחרים (match-detail.html, businesses.html - אזור "קבצי
// עסק" הכללי, standaloneRecording.js) בתור "שולח מייל גנרי" שמקבל to/subject/
// body מהלקוח כמו שהם. שינוי ההתנהגות שלו היה שובר את השימושים האחרים או
// דורש דגל מיוחד בכל קריאה קיימת - סיכון מיותר. הפונקציה הזו עצמאית,
// ממוקדת אך ורק בתיק המכירה, ולא נוגעת בשום קוד קיים.
//
// ההבדל המהותי מ-send-match-summary: כאן הלקוח (הדפדפן) *לעולם* לא שולח
// כתובת מייל של קונה, רשימת קבצים סופית או קישורי הורדה - הוא שולח רק
// business_id + buyer_id + file_ids + טקסט חופשי לעריכה (נושא/פתיח).
// כל השאר (אימייל הקונה, סטטוס ההסכם, רמת הסודיות של כל קובץ, קישורי
// ההורדה עצמם) נשלף ונבנה כאן בשרת, עם ה-service role key, ולא ניתן
// לזייף מהצד השני - זו הדרישה המרכזית בהנחיה (סעיף 7): החסימה חייבת
// להתקיים גם אם קוראים ל-API ישירות ומדלגים על ה-UI.
//
// כלל ההרשאה (זהה למה שכבר קיים ב-js/saleFileModule2.js בצד הלקוח - כאן
// הוא רק נאכף שוב, באמת, בשרת):
//   confidentiality_level = 1 (אנונימי) -> מותר לכל קונה, בכל מצב הסכם.
//   confidentiality_level = 2 (חסוי)    -> מותר רק אם leads.agreement_status
//                                          === 'יש הסכם חתום'. אחרת נכשל
//                                          כשל מוחלט (fail-closed) - לא
//                                          שולח את שאר הקבצים בשקט, לא
//                                          מוריד לבד את הקובץ החסום.
//
// כל ניסיון שליחה (הצלחה או כישלון/חסימה) נרשם ל-audit_log הקיים - אותה
// טבלה שכבר משמשת את שאר תיק המכירה (sfLogAudit בצד הלקוח) - לא טבלה
// מקבילה חדשה.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { evaluateSaleFileAccess, missingSaleFileEmailMessage } from '../_shared/sale-file-send-rules.js';
import { authorizeSaleFiles } from '../_shared/authorize-sale-files.ts';

function cleanEnv(v: string | undefined): string {
  return (v || '').trim();
}

const RESEND_API_KEY = cleanEnv(Deno.env.get('RESEND_API_KEY'));
// 09.10.2026 (Baruch): every email from BSD systems goes out as «צוות BSD <info@bsd-bbi.co.il>»
// with replies to info@bsd-bbi.co.il. Fixed in code on purpose: the shared RESEND_FROM_EMAIL
// secret is no longer read (it was unset/onboarding@resend.dev, which Resend only lets send
// to the account owner).
const MAIL_FROM = 'צוות BSD <info@bsd-bbi.co.il>';
const MAIL_REPLY_TO = 'info@bsd-bbi.co.il';
// 09.10.2026 (Baruch): every BSD email ends with the approved signature, no logo.
const SIGNATURE_TEXT = 'בברכה,\nצוות BSD\nמשביחים עסקים, מחברים הזדמנויות, מובילים עסקאות\ninfo@bsd-bbi.co.il | www.bsd-bbi.co.il';
const SIGNATURE_MARK = 'info@bsd-bbi.co.il | www.bsd-bbi.co.il';
const SIGNATURE_HTML = '<div dir="rtl" style="margin-top:22px;padding-top:12px;border-top:1px solid #e3d9bf;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#1f2d3d;text-align:right">'
  + 'בברכה,<br><b>צוות BSD</b><br><span style="color:#8a6d1f">משביחים עסקים, מחברים הזדמנויות, מובילים עסקאות</span><br>'
  + '<span dir="ltr"><a href="mailto:info@bsd-bbi.co.il" style="color:#0f5ea8;text-decoration:none">info@bsd-bbi.co.il</a> | <a href="https://www.bsd-bbi.co.il/" style="color:#0f5ea8;text-decoration:none">www.bsd-bbi.co.il</a></span></div>';
const SIGNED_URL_SECONDS = 60 * 60 * 24 * 7; // שבוע - זהה לקבוע הקיים (SF_SIGNED_URL_SECONDS) בצד הלקוח
const SALE_FILE_BUCKET = 'business-files';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  };
}

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
  });
}

function esc(s: string): string {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string
  ));
}

// 03.09.2026: תוקן באג פוטנציאלי - עד כה שום קריאה חיצונית (auth, storage,
// Resend) לא הייתה מוגבלת בזמן, כך שאם אחת מהן נתקעת (רשת איטית/ספק לא
// מגיב) הפונקציה כולה נתקעת ללא סוף והלקוח נשאר על "שולח..." בלי תשובה
// לעולם. כל קריאה חיצונית עוברת עכשיו דרך withTimeout כדי שתמיד תוחזר
// תשובה סופית ללקוח (הצלחה או שגיאת timeout מפורשת).
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout: ${label} לא הגיב תוך ${ms / 1000} שניות`)), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); },
                 (e) => { clearTimeout(timer); reject(e); });
  });
}

function log(step: string, details?: Record<string, unknown>) {
  // 03.09.2026: לוגים מסודרים לכל שלב קריטי, לצפייה ב-Supabase Edge Function
  // Logs - כדי לאתר בדיוק איפה תקוע ניסיון שליחה עתידי, בלי לנחש.
  console.log(`[send-sale-files-to-buyer] ${step}`, details ? JSON.stringify(details) : '');
}

async function logAttempt(details: Record<string, unknown>, actorId: string | null, businessId: string) {
  try {
    await supabase.from('audit_log').insert({
      table_name: 'business_sale_files',
      record_id: businessId,
      action: 'send_sale_files_to_buyer',
      actor_id: actorId,
      details,
    });
  } catch (_e) {
    // כמו ב-sfLogAudit הקיים בצד הלקוח: תיעוד לא חוסם את התוצאה עצמה,
    // אבל השליחה/החסימה כבר קרתה בפועל לפני הניסיון לתעד.
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders() });
  }

  let actorId: string | null = null;
  let businessIdForLog = '';

  try {
    log('start');
    // 1. אימות משתמש מחובר (זהה לתבנית ב-send-match-summary הקיים)
    const authHeader = req.headers.get('Authorization') || '';
    const jwt = authHeader.replace('Bearer ', '');
    const { data: userData, error: userErr } = await withTimeout(
      supabase.auth.getUser(jwt), 10000, 'אימות משתמש (auth.getUser)'
    );
    if (userErr || !userData?.user) {
      log('auth_failed', { error: userErr?.message });
      return jsonResponse(401, { error: 'לא מחובר' });
    }
    actorId = userData.user.id;
    log('auth_ok', { actorId });

    const body = await req.json();
    const { business_id, buyer_id, broker_id, recipient_type, file_ids, subject, intro_text, intro_html } = body || {};
    // 05.09.2026 (שליחה לבעל העסק): נוסף מסלול שלישי 'owner' - מזוהה אך ורק
    // לפי business_id (יש בעל עסק אחד בלבד לכל עסק, אין owner_id נפרד).
    const recipientType: 'buyer' | 'broker' | 'owner' = recipient_type === 'broker' ? 'broker' : (recipient_type === 'owner' ? 'owner' : 'buyer');
    const recipientId = recipientType === 'broker' ? broker_id : (recipientType === 'owner' ? business_id : buyer_id);
    businessIdForLog = business_id || '';
    log('body_parsed', { business_id, recipient_type: recipientType, recipient_id: recipientId, file_ids_count: Array.isArray(file_ids) ? file_ids.length : null });

    if (!business_id || !recipientId || !Array.isArray(file_ids) || !file_ids.length) {
      return jsonResponse(400, { error: 'חסרים שדות חובה: business_id, buyer_id/broker_id, file_ids (רשימה לא ריקה)' });
    }

    if (!await authorizeSaleFiles(supabase, actorId!, business_id, recipientType, recipientId, file_ids)) {
      return jsonResponse(403, { error: 'אין הרשאה לחומרים או לנמען שנבחר' });
    }

    // 2. שליפת פרטי הנמען מה-DB (לא מהלקוח) - כולל agreement_status האמיתי כרגע.
    //    03.09.2026: נוסף מסלול מתווך/סוכן, לגמרי בנפרד מהמסלול הקיים לקונה -
    //    שולף מטבלת brokers במקום leads, ומוסיף בדיקת חסימה (status='חסום')
    //    שאין לה מקבילה אצל קונים. מסלול הקונה למטה נשאר בדיוק כפי שהיה.
    let buyer: { id: string; owner_language?:string; full_name?: string; first_name?: string; last_name?: string; email?: string; phone?: string; agreement_status?: string } | null = null;
    if (recipientType === 'broker') {
      const { data: broker, error: brokerErr } = await supabase
        .from('brokers')
        .select('id, owner_language, full_name, first_name, last_name, email, phone, agreement_status, status')
        .eq('id', recipientId)
        .eq('is_archived', false)
        .maybeSingle();
      if (brokerErr) { log('broker_lookup_error', { message: brokerErr.message }); return jsonResponse(500, { error: 'שגיאה בשליפת פרטי המתווך: ' + brokerErr.message }); }
      if (!broker) { log('broker_not_found'); return jsonResponse(404, { error: 'מתווך לא נמצא' }); }
      if (broker.status === 'חסום') {
        log('broker_blocked', { broker_id: broker.id });
        await logAttempt({ broker_id: broker.id, reason: 'broker_blocked', status: 'blocked' }, actorId, business_id);
        return jsonResponse(403, { error: 'מתווך זה חסום - לא ניתן לשלוח אליו חומרים חדשים' });
      }
      buyer = broker;
    } else if (recipientType === 'owner') {
      // 05.09.2026 (שליחה לבעל העסק): שליפה ישירה מטבלת businesses לפי מזהה
      // העסק - אין טבלה נפרדת לבעלים, השדות (owner_name/phone/email) יושבים
      // על שורת העסק עצמה. אין כאן בדיקת חסימה (status='חסום') כמו אצל
      // מתווכים - אין מקבילה כזו לבעל עסק.
      const { data: bizOwnerRow, error: ownerErr } = await supabase
        .from('businesses')
        .select('owner_language, owner_name, owner_phone, owner_email')
        .eq('id', business_id)
        .maybeSingle();
      if (ownerErr) { log('owner_lookup_error', { message: ownerErr.message }); return jsonResponse(500, { error: 'שגיאה בשליפת פרטי בעל העסק: ' + ownerErr.message }); }
      if (!bizOwnerRow) { log('owner_not_found'); return jsonResponse(404, { error: 'עסק לא נמצא' }); }
      buyer = { id: business_id, owner_language:bizOwnerRow.owner_language, full_name: bizOwnerRow.owner_name || '', phone: bizOwnerRow.owner_phone || '', email: bizOwnerRow.owner_email || '' };
    } else {
      const { data: leadBuyer, error: buyerErr } = await supabase
        .from('leads')
        .select('id, owner_language, full_name, first_name, last_name, email, phone, agreement_status')
        .eq('id', recipientId)
        .eq('type', 'buyer')
        .maybeSingle();
      if (buyerErr) { log('buyer_lookup_error', { message: buyerErr.message }); return jsonResponse(500, { error: 'שגיאה בשליפת פרטי הקונה: ' + buyerErr.message }); }
      if (!leadBuyer) { log('buyer_not_found'); return jsonResponse(404, { error: 'קונה לא נמצא' }); }
      buyer = leadBuyer;
    }
    log('buyer_ok', { has_email: !!buyer.email, agreement_status: buyer.agreement_status || null });
    if (!buyer.email) {
      await logAttempt({ buyer_id: recipientId, recipient_type: recipientType, reason: 'buyer_missing_email', status: 'failed' }, actorId, business_id);
      return jsonResponse(400, { error: missingSaleFileEmailMessage(recipientType) });
    }
    const buyerName = buyer.full_name || [buyer.first_name, buyer.last_name].filter(Boolean).join(' ') || (recipientType === 'broker' ? 'מתווך' : recipientType === 'owner' ? 'בעל העסק' : 'קונה');

    // 3. שליפת הקבצים מה-DB לפי business_id+id בלבד - מתעלמים לגמרי משם קובץ/
    //    רמת סודיות/נתיב שהלקוח אולי שלח; רק מה שבאמת רשום כרגע ב-DB קובע.
    const { data: files, error: filesErr } = await supabase
      .from('business_sale_files')
      .select('id, file_name, storage_path, confidentiality_level, category, document_type')
      .eq('business_id', business_id)
      .eq('status', 'active')
      .in('id', file_ids);
    if (filesErr) { log('files_lookup_error', { message: filesErr.message }); return jsonResponse(500, { error: 'שגיאה בשליפת הקבצים: ' + filesErr.message }); }
    log('files_ok', { found_count: (files || []).length, requested_count: file_ids.length });

    // 4. הכלל המרכזי - נאכף כאן, לא רק בממשק: קובץ חסוי (confidentiality_level=2)
    //    מותר אך ורק לקונה עם agreement_status === 'יש הסכם חתום'. ספק במצב
    //    ההסכם = חסימה (ברירת המחדל היא חסימה, לפי סעיף 7 בהנחיה).
    //    05.09.2026: בעל העסק תמיד "signed" - הוא הבעלים של המידע.
    const access = evaluateSaleFileAccess({
      recipientType, agreementStatus: buyer.agreement_status, file_ids, files: files || [],
    });
    if (!access.ok) {
      await logAttempt({
        recipient_id: recipientId, recipient_type: recipientType, buyer_email: buyer.email, file_ids,
        missing_file_ids: access.missing || null,
        disallowed_files: (access.disallowed || []).map((f) => ({ id: f.id, name: f.file_name })),
        agreement_status_at_send: buyer.agreement_status || 'אין הסכם',
        status: access.reason === 'confidentiality_blocked' ? 'blocked' : 'failed',
        reason: access.reason,
      }, actorId, business_id);
      return jsonResponse(access.status, {
        error: access.error,
        ...(access.disallowed ? { disallowed_file_ids: access.disallowed.map((f) => f.id) } : {}),
      });
    }
    const signed = access.signed;

    // 5. יצירת קישורי הורדה מאובטחים - נוצרים כאן, בשרת, ולעולם לא מתקבלים מהלקוח
    log('signed_urls_start', { count: (files || []).length });
    const english=buyer.owner_language==='en';
    if(english){
      for(const f of files||[]){
        if(!await englishStored(supabase,f.storage_path))return jsonResponse(409,{error:'נדרש קובץ PDF עם טקסט מאומת באנגלית בכל עמוד. השליחה נעצרה.'});
      }
    }
    const linkItems: { name: string; url: string }[] = [];
    for (const f of files || []) {
      let signedUrlData, linkErr;
      try {
        ({ data: signedUrlData, error: linkErr } = await withTimeout(
          supabase.storage.from(SALE_FILE_BUCKET).createSignedUrl(f.storage_path, SIGNED_URL_SECONDS, { download: english?'BSD Document '+(linkItems.length+1)+'.pdf':f.file_name || true }),
          10000, `יצירת קישור עבור ${f.file_name}`
        ));
      } catch (te) {
        log('signed_url_timeout', { file: f.file_name, error: te instanceof Error ? te.message : String(te) });
        await logAttempt({ recipient_id: recipientId, recipient_type: recipientType, file_ids, status: 'failed', reason: 'signed_url_timeout', failed_file: f.file_name }, actorId, business_id);
        return jsonResponse(504, { error: `יצירת קישור הורדה נתקעה עבור "${f.file_name}" (זמן קצוב) - נסה שוב` });
      }
      if (linkErr || !signedUrlData?.signedUrl) {
        log('signed_url_failed', { file: f.file_name, error: linkErr?.message });
        await logAttempt({ recipient_id: recipientId, recipient_type: recipientType, file_ids, status: 'failed', reason: 'signed_url_failed', failed_file: f.file_name }, actorId, business_id);
        return jsonResponse(500, { error: `יצירת קישור הורדה נכשלה עבור "${f.file_name}": ${linkErr?.message || 'שגיאה לא ידועה'}` });
      }
      linkItems.push({ name: english?'BSD Document '+(linkItems.length+1)+'.pdf':f.file_name, url: signedUrlData.signedUrl });
    }
    log('signed_urls_ok', { count: linkItems.length });

    let finalSubject = (subject && String(subject).trim()) || `חומרי מכירה${signed ? '' : ' (אנונימי)'}`;
    let safeIntroText = (intro_text && String(intro_text)) || `שלום ${buyerName},\n\nמצורפים קישורים להורדת החומרים (בתוקף לשבוע):`;

    if(english){
      try{
        [finalSubject,safeIntroText]=await Promise.all([
          englishText(subject||'Your requested documents from BSD'),
          englishText(intro_text||'Hello, here are the documents you requested. These links are valid for one week.')
        ]);
        if(/[\r\n]/.test(finalSubject))throw Error();
      }catch{return jsonResponse(409,{error:'התרגום לאנגלית לא הושלם. המייל לא נשלח.'})}
    }
    // Staging check: same auth, recipient, confidentiality and signed links,
    // but Resend is not called and no match row is written. The response says
    // dry_run so a caller cannot mistake it for a delivered email.
    if (body && body.dry_run === true) {
      log('dry_run', { to: buyer.email, resend_configured: !!RESEND_API_KEY, files: linkItems.length });
      await logAttempt({
        recipient_id: recipientId, recipient_type: recipientType, buyer_email: buyer.email, file_ids,
        file_names: (files || []).map((f) => f.file_name),
        status: 'dry_run', reason: 'dry_run', resend_configured: !!RESEND_API_KEY,
      }, actorId, business_id);
      return jsonResponse(200, {
        ok: true,
        dry_run: true,
        to: buyer.email,
        subject: finalSubject,
        file_names: (files || []).map((f) => f.file_name),
        file_count: linkItems.length,
        resend_configured: !!RESEND_API_KEY,
        match_action: 'skipped',
      });
    }

    if (!RESEND_API_KEY) {
      log('resend_not_configured');
      await logAttempt({ recipient_id: recipientId, recipient_type: recipientType, file_ids, status: 'failed', reason: 'resend_not_configured' }, actorId, business_id);
      return jsonResponse(500, { error: 'שליחת המייל לא הוגדרה בשרת (מפתח RESEND חסר). פנה למנהל המערכת — שום מייל לא יצא.' });
    }
    const safeIntroHtml = !english && intro_html ? String(intro_html) : `<p style="font-size:15px;">${esc(safeIntroText).replace(/\n/g, '<br>')}</p>`;

    const bodyText =
      safeIntroText + '\n\n' +
      linkItems.map((l) => `${l.name}:\n${l.url}`).join('\n\n') +
      '\n\n' + (english?signature:SIGNATURE_TEXT);

    const htmlBody = `
      <div dir="${english?'ltr':'rtl'}" style="font-family:Heebo,Rubik,Arial,sans-serif;color:#0e1b34;max-width:520px;">
        ${safeIntroHtml}
        <div style="margin:18px 0;">
          ${linkItems.map((l) => `
            <div style="border:1px solid #e5e1d5;border-radius:10px;padding:12px 16px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:12px;">
              <div style="font-weight:700;font-size:14px;">${esc(l.name)}</div>
              <a href="${l.url}" style="background:#c9a24b;color:#1c2333;text-decoration:none;font-weight:700;font-size:13px;padding:8px 16px;border-radius:8px;white-space:nowrap;">📥 ${english?'Download':'הורדה'}</a>
            </div>`).join('')}
        </div>
        ${english?signatureHtml:SIGNATURE_HTML}
      </div>`;

    // 6. שליפת פרטי המשתמש המבצע (לשם בתיעוד, לא רק uuid)
    let actorLabel = actorId;
    try {
      const { data: actorProfile } = await supabase.from('profiles').select('full_name, email').eq('id', actorId).maybeSingle();
      if (actorProfile) actorLabel = actorProfile.full_name || actorProfile.email || actorId;
    } catch (_e) { /* לא חוסם */ }

    // Replies always go to info@ (09.10.2026); the caller's reply_to is no longer used.
    const replyTo = MAIL_REPLY_TO;

    log('resend_call_start', { to: buyer.email, from: MAIL_FROM });
    let resp: Response;
    try {
      // 03.09.2026: זה ה-await החיצוני הכי חשוד לתקיעה ללא סוף (קריאת רשת
      // יחידה, בלי טיפול קודם ב-timeout) - AbortController מבטיח שגם אם
      // Resend לא עונה בכלל, הלקוח יקבל תשובה סופית תוך 15 שניות ולא יישאר
      // על "שולח..." לנצח.
      const controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), 15000);
      resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          from: english?'BSD Business Brokers Israel <info@bsd-bbi.co.il>':MAIL_FROM,
          to: [buyer.email],
          subject: finalSubject,
          text: bodyText,
          html: htmlBody,
          ...(replyTo ? { reply_to: replyTo } : {}),
        }),
      });
      clearTimeout(abortTimer);
    } catch (fe) {
      const isAbort = fe instanceof Error && fe.name === 'AbortError';
      log('resend_call_exception', { aborted: isAbort, error: fe instanceof Error ? fe.message : String(fe) });
      await logAttempt({
        buyer_id, buyer_email: buyer.email, file_ids, status: 'failed',
        reason: isAbort ? 'resend_timeout' : 'resend_network_error',
        error: fe instanceof Error ? fe.message : String(fe),
      }, actorId, business_id);
      return jsonResponse(isAbort ? 504 : 502, {
        error: isAbort
          ? 'שירות המייל (Resend) לא הגיב תוך 15 שניות - נסה שוב'
          : `שגיאת רשת בקריאה לשירות המייל: ${fe instanceof Error ? fe.message : String(fe)}`,
      });
    }
    log('resend_call_done', { status: resp.status });
    const respBody = await resp.json().catch(() => ({}));

    if (!resp.ok) {
      const detail = (respBody && (respBody.message || respBody.error)) || `HTTP ${resp.status}`;
      await logAttempt({
        recipient_id: recipientId, recipient_type: recipientType, buyer_email: buyer.email, file_ids, file_names: (files || []).map((f) => f.file_name),
        agreement_status_at_send: buyer.agreement_status || 'אין הסכם', performed_by: actorLabel,
        status: 'failed', reason: 'resend_api_error', error: detail,
      }, actorId, business_id);
      return jsonResponse(500, { error: `שליחה דרך Resend נכשלה: ${detail}` });
    }

    // 7. תיעוד הצלחה - כולל בדיוק מה שסעיף 6 בהנחיה דורש
    await logAttempt({
      recipient_id: recipientId, recipient_type: recipientType, buyer_email: buyer.email,
      file_ids, file_names: (files || []).map((f) => f.file_name),
      file_confidentiality: (files || []).map((f) => ({ id: f.id, name: f.file_name, confidentiality_level: f.confidentiality_level })),
      agreement_status_at_send: buyer.agreement_status || 'אין הסכם',
      performed_by: actorLabel, subject: finalSubject,
      status: 'sent',
    }, actorId, business_id);

    log('sent_ok', { buyer_email: buyer.email });

    // 03.09.2026: תיעוד אוטומטי במרכז ההתאמות - לפי הנחיה מפורשת. מתבצע
    // אך ורק כאן, אחרי שהמייל נשלח בהצלחה בפועל דרך Resend (לא לפני).
    // בכוונה בתוך הפונקציה הקשיחה הזו (שרת, service role) ולא בצד הלקוח -
    // כך שהתיעוד קורה גם אם מישהו קורא ל-API הזה ישירות ומדלג על ה-UI,
    // ולא ניתן לזייף buyer_id/business_id מהלקוח (סעיף 2 בהנחיה: לפי
    // IDs אמיתיים, לא לפי שמות). כשל בבלוק הזה לעולם לא הופך שליחת מייל
    // מוצלחת לכישלון כלפי המשתמש - התיעוד הוא תוספת, לא תנאי.
    //
    // 03.09.2026 (מודול מתווכים, שלב 3): מסלול קונה למטה נשאר בדיוק
    // כפי שהיה - התנאי recipientType==='broker' מוסיף ענף מקביל בלבד,
    // שכותב ל-broker_id/counterparty_type='broker' ב-matches (לא buyer_id),
    // ומתעד גם בטבלת broker_document_log (אין מקבילה כזו לקונים - זו
    // דרישה ייעודית למתווכים, "מעקב עסקים ומסמכים שהועברו").
    // 05.09.2026 (שליחה לבעל העסק): matches הוא מושג ששייך רק לקונה/מתווך
    // (התאמה בין העסק לצד חיצוני) - אין "התאמה" מול בעל העסק עצמו, ולכן כל
    // בלוק תיעוד ה-matches/broker_document_log מדולג לגמרי במסלול הזה.
    let matchAction: 'created' | 'updated' | 'failed' | 'skipped' = 'failed';
    if (recipientType === 'owner') {
      matchAction = 'skipped';
    } else {
      try {
        const fileNamesText = (files || []).map((f) => f.file_name).join(', ');
        const actionText = `נשלחו ל${recipientType === 'broker' ? 'מתווך' : 'קונה'} ${buyerName} קבצים: ${fileNamesText} (מייל)`;
        const nowIso = new Date().toISOString();

        const matchQuery = recipientType === 'broker'
          ? supabase.from('matches').select('id').eq('business_id', business_id).eq('broker_id', recipientId).maybeSingle()
          : supabase.from('matches').select('id').eq('business_id', business_id).eq('buyer_id', recipientId).maybeSingle();
        const { data: existingMatch, error: matchLookupErr } = await matchQuery;
        if (matchLookupErr) throw matchLookupErr;

        let matchId: string | undefined = existingMatch?.id;
        if (existingMatch) {
          const { error: updErr } = await supabase.from('matches')
            .update({ last_action: actionText, last_action_at: nowIso })
            .eq('id', existingMatch.id);
          if (updErr) throw updErr;
          matchAction = 'updated';
          log('match_updated', { match_id: existingMatch.id });
        } else {
          const insertPayload: Record<string, unknown> = recipientType === 'broker'
            ? { business_id, broker_id: recipientId, counterparty_type: 'broker', status: 'תקציר נשלח',
                match_source: 'אוטומטי - נשלחו קבצים במייל', last_action: actionText, last_action_at: nowIso, created_by: actorId }
            : { business_id, buyer_id: recipientId, status: 'חומרים מלאים נשלחו',
                match_source: 'אוטומטי - נשלחו קבצים במייל', last_action: actionText, last_action_at: nowIso, created_by: actorId };
          const { data: newMatch, error: insErr } = await supabase.from('matches')
            .insert(insertPayload).select('id').single();
          if (insErr) throw insErr;
          matchAction = 'created';
          matchId = newMatch?.id;
          log('match_created', { match_id: newMatch?.id });
        }

        if (recipientType === 'broker') {
          const docLogRows = (files || []).map((f) => ({
            broker_id: recipientId, business_id, match_id: matchId || null,
            file_id: f.id, file_name: f.file_name, document_type: f.document_type || f.category || null,
            channel: 'email', sent_by: actorId,
          }));
          const { error: docLogErr } = await supabase.from('broker_document_log').insert(docLogRows);
          if (docLogErr) log('broker_document_log_failed', { error: docLogErr.message });
        }
      } catch (me) {
        log('match_documentation_failed', { error: me instanceof Error ? me.message : String(me) });
      }
    }

    return jsonResponse(200, { ok: true, match_action: matchAction });
  } catch (e) {
    log('unhandled_exception', { error: e instanceof Error ? e.message : String(e) });
    await logAttempt({ status: 'failed', reason: 'exception', error: e instanceof Error ? e.message : String(e) }, actorId, businessIdForLog);
    return jsonResponse(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
