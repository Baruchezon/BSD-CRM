import {englishStored} from './english-pdf.ts';
import {signature,signatureHtml,englishText,englishName} from './language.ts';
// BSD CRM - get-sale-files-signed-links Edge Function
//
// 03.09.2026: נוצר לפי הנחיה מפורשת - הוספת ערוץ שליחה נוסף (WhatsApp)
// לצד המייל הקיים במסך "שליחת חומרים לקונה" (תיק המכירה), בלי לשנות או
// לגעת ב-send-sale-files-to-buyer הקיים (שעובד עכשיו נכון, אחרי תיקון
// אמיתי) בשום צורה.
//
// למה פונקציה נפרדת ולא הרחבה של send-sale-files-to-buyer: ההנחיה המפורשת
// הייתה "אל תשנה ואל תיגע במנגנון שליחת המייל שעובד" - כל שינוי, אפילו
// אדיטיבי (פרמטר channel חדש וכו'), הוא סיכון מיותר לזרימה השברירית שזה
// עתה תוקנה. הפונקציה הזו עצמאית לגמרי: היא לא שולחת שום מייל, לא נוגעת
// ב-Resend בכלל - היא רק מייצרת קישורי הורדה חתומים, לשימוש ב-WhatsApp.
//
// כלל ההרשאה זהה בדיוק לזה שכבר קיים ונאכף ב-send-sale-files-to-buyer -
// קובץ חסוי (confidentiality_level=2) מותר רק לקונה עם הסכם סודיות חתום.
// הכלל נאכף כאן שוב, עצמאית, בשרת - לא רק שהלקוח מסנן אותו בממשק - כדי
// שגם קריאת API ישירה לא תעקוף את החסימה, בדיוק כמו בערוץ המייל.
//
// כל ניסיון (הצלחה/חסימה/כישלון) נרשם ל-audit_log הקיים, עם action
// נפרד ('get_whatsapp_links') כדי להבדיל מרישומי המייל.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { evaluateSaleFileAccess } from '../_shared/sale-file-send-rules.js';
import { authorizeSaleFiles } from '../_shared/authorize-sale-files.ts';

const SIGNED_URL_SECONDS = 60 * 60 * 24 * 7; // שבוע - זהה לקבוע במייל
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

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout: ${label} לא הגיב תוך ${ms / 1000} שניות`)), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); },
                 (e) => { clearTimeout(timer); reject(e); });
  });
}

function log(step: string, details?: Record<string, unknown>) {
  console.log(`[get-sale-files-signed-links] ${step}`, details ? JSON.stringify(details) : '');
}

async function logAttempt(details: Record<string, unknown>, actorId: string | null, businessId: string) {
  try {
    await supabase.from('audit_log').insert({
      table_name: 'business_sale_files',
      record_id: businessId,
      action: 'get_whatsapp_links',
      actor_id: actorId,
      details,
    });
  } catch (_e) { /* לא חוסם */ }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders() });
  }

  let actorId: string | null = null;
  let businessIdForLog = '';

  try {
    log('start');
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

    const body = await req.json();
    const { business_id, buyer_id, broker_id, recipient_type, file_ids } = body || {};
    // 05.09.2026 (שליחה לבעל העסק): מקביל לטיפול ב-send-sale-files-to-buyer -
    // מסלול 'owner' נוסף, מזוהה אך ורק לפי business_id.
    const recipientType: 'buyer' | 'broker' | 'owner' = recipient_type === 'broker' ? 'broker' : (recipient_type === 'owner' ? 'owner' : 'buyer');
    const recipientId = recipientType === 'broker' ? broker_id : (recipientType === 'owner' ? business_id : buyer_id);
    businessIdForLog = business_id || '';

    if (!business_id || !recipientId || !Array.isArray(file_ids) || !file_ids.length) {
      return jsonResponse(400, { error: 'חסרים שדות חובה: business_id, buyer_id/broker_id, file_ids (רשימה לא ריקה)' });
    }

    if (!await authorizeSaleFiles(supabase, actorId!, business_id, recipientType, recipientId, file_ids)) {
      return jsonResponse(403, { error: 'אין הרשאה לחומרים או לנמען שנבחר' });
    }

    // שליפת פרטי הנמען מה-DB בלבד (לא מהלקוח) - כולל agreement_status האמיתי.
    // 03.09.2026: נוסף מסלול מתווך/סוכן (brokers) בנפרד לגמרי ממסלול הקונה
    // הקיים (leads) - כולל בדיקת חסימה (status='חסום') שאין לה מקבילה
    // אצל קונים. מסלול הקונה למטה נשאר בדיוק כפי שהיה.
    let buyer: { id: string; owner_language?:string; full_name?: string; first_name?: string; last_name?: string; phone?: string; agreement_status?: string } | null = null;
    if (recipientType === 'broker') {
      const { data: broker, error: brokerErr } = await supabase
        .from('brokers')
        .select('id, owner_language, full_name, first_name, last_name, phone, agreement_status, status')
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
      // 05.09.2026 (שליחה לבעל העסק): שליפה ישירה מטבלת businesses, זהה
      // בדיוק לענף המקביל ב-send-sale-files-to-buyer.
      const { data: bizOwnerRow, error: ownerErr } = await supabase
        .from('businesses')
        .select('owner_language, owner_name, owner_phone, owner_email')
        .eq('id', business_id)
        .maybeSingle();
      if (ownerErr) { log('owner_lookup_error', { message: ownerErr.message }); return jsonResponse(500, { error: 'שגיאה בשליפת פרטי בעל העסק: ' + ownerErr.message }); }
      if (!bizOwnerRow) { log('owner_not_found'); return jsonResponse(404, { error: 'עסק לא נמצא' }); }
      buyer = { id: business_id, owner_language:bizOwnerRow.owner_language, full_name: bizOwnerRow.owner_name || '', phone: bizOwnerRow.owner_phone || '' };
    } else {
      const { data: leadBuyer, error: buyerErr } = await supabase
        .from('leads')
        .select('id, owner_language, full_name, first_name, last_name, phone, agreement_status')
        .eq('id', recipientId)
        .eq('type', 'buyer')
        .maybeSingle();
      if (buyerErr) { log('buyer_lookup_error', { message: buyerErr.message }); return jsonResponse(500, { error: 'שגיאה בשליפת פרטי הקונה: ' + buyerErr.message }); }
      if (!leadBuyer) { log('buyer_not_found'); return jsonResponse(404, { error: 'קונה לא נמצא' }); }
      buyer = leadBuyer;
    }
    // שליפת הקבצים מה-DB בלבד - מתעלמים משם/רמת סודיות שהלקוח שלח
    const { data: files, error: filesErr } = await supabase
      .from('business_sale_files')
      .select('id, file_name, storage_path, confidentiality_level')
      .eq('business_id', business_id)
      .eq('status', 'active')
      .in('id', file_ids);
    if (filesErr) { log('files_lookup_error', { message: filesErr.message }); return jsonResponse(500, { error: 'שגיאה בשליפת הקבצים: ' + filesErr.message }); }

    // אותו כלל הרשאה בדיוק כמו במייל - נאכף שוב, עצמאית, בשרת.
    // בעל העסק תמיד "signed" (evaluateSaleFileAccess).
    const access = evaluateSaleFileAccess({
      recipientType, agreementStatus: buyer.agreement_status, file_ids, files: files || [],
    });
    if (!access.ok) {
      await logAttempt({
        recipient_id: recipientId, recipient_type: recipientType, file_ids,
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

    // יצירת קישורי הורדה מאובטחים - נוצרים כאן, בשרת, ולעולם לא מתקבלים מהלקוח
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

    await logAttempt({
      recipient_id: recipientId, recipient_type: recipientType, file_ids, file_names: (files || []).map((f) => f.file_name),
      agreement_status_at_send: buyer.agreement_status || 'אין הסכם',
      performed_by: actorId, status: 'links_generated',
    }, actorId, business_id);

    log('done', { count: linkItems.length });
    let intro='';
    if(english)try{intro=await englishText(body.intro_text||'Hello, here are your requested documents from BSD.')}catch{return jsonResponse(409,{error:'תרגום ההודעה לאנגלית לא הושלם'})}
    return jsonResponse(200, { ok: true, english,intro,links: linkItems, buyer_phone: buyer.phone || null });
  } catch (e) {
    log('unhandled_exception', { error: e instanceof Error ? e.message : String(e) });
    await logAttempt({ status: 'failed', reason: 'exception', error: e instanceof Error ? e.message : String(e) }, actorId, businessIdForLog);
    return jsonResponse(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
