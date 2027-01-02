// BSD WhatsApp Cloud API (077-444-6707) - shared CRM client helpers. 11.10.2026, branch eldad/whatsapp-cloud-api.
// Hidden unless BSD_CONFIG.WHATSAPP_API_UI === true (default false in js/config.js), so merging this file changes
// nothing that users see. The existing 054 wa.me buttons (waSendModule.js etc.) are NOT touched by this module.
// All sending goes through the edge function whatsapp-send, which enforces mode / per-card channel / 24h window /
// consent / permissions on the server. Reads use the normal Supabase client, so RLS decides what each role sees.
(function (root) {
  'use strict';

  const ERRORS = { english_only:'המסלול זמין בעברית בלבד. יש לבחור הודעה חופשית או מסמך באנגלית.',english_pdf:'נדרש PDF עם טקסט באנגלית בכל עמוד. מסמך סרוק או מעורב לא יישלח.',language_unavailable:'לא ניתן לאמת את התרגום לאנגלית. לא נשלח דבר.',link_english_card:'יש לקשר את השיחה לכרטיס באנגלית לפני השליחה.', template_not_ready:'תבנית השירות טרם אושרה', too_long:'יש לקצר את ההודעה ל 1600 תווים',
    disabled: 'שליחה מ-077 עדיין לא הופעלה',
    not_configured: 'חיבור ה-WhatsApp העסקי עדיין לא הוגדר',
    record_not_on_api_channel: 'הכרטיס עדיין משויך לוואטסאפ האישי (054). מנהל יכול להעביר אותו ל-077',
    archived: 'הכרטיס בארכיון',
    phone_not_on_record: 'המספר אינו בכרטיס. רק מנהל יכול לאשר מספר אחר לשליחה זו.',
    dry_run_number_not_allowed: 'מצב בדיקה: אפשר לשלוח רק למספר הבדיקה של ברוך',
    window_closed_use_template: 'עברו 24 שעות מההודעה האחרונה של הלקוח. יש לבחור תבנית מאושרת',
    opted_out: 'הלקוח ביקש להסיר את עצמו. אין לשלוח לו הודעות',
    no_consent: 'אין אישור לקבלת הודעות WhatsApp בכרטיס',
    no_marketing_consent: 'אין אישור לקבלת פרסומת בכרטיס',
    already_signed: 'ההסכם כבר חתום',
    rate_limited_daily: 'הגעתם למכסת ההודעות היומית',
    rate_limited_user: 'יותר מדי הודעות בדקה. נסו שוב בעוד רגע',
    record_required_for_template: 'יש לשייך את השיחה לכרטיס לפני שליחת תבנית',
    client_request_id_required: 'חסר מזהה שליחה. יש לפתוח מחדש את מסך ההודעה',
    forbidden_agreement: 'אין לך הרשאה לשלוח הסכמים',
    forbidden_record: 'אין לך הרשאה לכרטיס הזה',
    forbidden_conversation: 'אין לך הרשאה לשיחה הזו',
    forbidden_role: 'אין לך הרשאה לשלוח הודעות',
    forbidden_document: 'אין הרשאה לקובץ',
    bad_signing_url: 'קישור החתימה לא תקין',
    bad_url_target: 'הקישור לא תקין (מותר רק לאתרי BSD)',
    no_agreement_link_to_remind: 'לא נמצא הסכם שנשלח מ-077 לכרטיס הזה',
    bad_param: 'אחד השדות בתבנית חסר או לא תקין',
    bad_phone: 'יש להזין מספר תקין אחד. בישראל יש להתחיל באפס ובחו״ל יש להוסיף קידומת מדינה עם סימן פלוס.',
    phone_changed:'המספר השתנה בזמן הבדיקה. יש לפתוח שוב את חלון השליחה ולבדוק את היעד.',
    phone_in_use:'המספר משויך לכרטיס אחר. יש לבדוק את פרטי הנמען.',
    confirm_phone:'יש לבדוק ולאשר את המספר המתוקן לפני השליחה.',
    self_phone:'מספר היעד הוא קו השליחה של BSD. יש לבחור מספר של לקוח.',
    phone_check_failed:'לא ניתן לבדוק את המספר כרגע. יש לנסות שוב.',
    network:'לא התקבל אישור מהשרת. יש לבדוק בשיחה לפני ניסיון נוסף.',
    bad_response:'לא התקבל אישור מהשרת. יש לבדוק בשיחה לפני ניסיון נוסף.',
    uncertain:'אין אישור מהספק. יש לבדוק בשיחה לפני ניסיון נוסף.',
    duplicate:'הבקשה כבר נקלטה. יש לבדוק בשיחה לפני ניסיון נוסף.',
    send_failed: 'השליחה נכשלה',
    document_not_found: 'הקובץ לא נמצא',
    document_too_large: 'הקובץ גדול מדי',
    empty_text: 'אין טקסט לשליחה',
    unauthorized: 'יש להתחבר מחדש',
  };
  function errorText(code) { return ERRORS[code] || ('שגיאה: ' + (code || 'לא ידועה')); }

  const WINDOW_MS = 24 * 3600 * 1000;
  function windowState(lastInboundAt, now) {
    const t = lastInboundAt ? Date.parse(lastInboundAt) : NaN;
    const n = (now || new Date()).getTime();
    if (!Number.isFinite(t) || n - t >= WINDOW_MS) return { open: false, hoursLeft: 0, label: 'חלון 24 השעות סגור: שליחה בתבנית בלבד' };
    const h = Math.max(0, (WINDOW_MS - (n - t)) / 3600000);
    return { open: true, hoursLeft: h, label: h >= 1 ? `אפשר לכתוב חופשי עוד ${Math.floor(h)} שעות` : `אפשר לכתוב חופשי עוד ${Math.max(1, Math.round(h * 60))} דקות` };
  }
  const STATUS_ICON = { sending: '🕓', accepted: '✓', sent: '✓', delivered: '✓✓', read: '✓✓ נקרא', failed: '⚠️ נכשל', refused: '⛔ נחסם', uncertain: '❔', simulated: '🧪 סימולציה', received: '' };
  function statusIcon(s) { return STATUS_ICON[s] ?? ''; }
  const KIND = { leads: 'קונה / ליד', businesses: 'בעל עסק', brokers: 'מתווך', training_leads:'הכשרה' };
  function recordHref(table, id) {
    if (!table || !id) return null;
    if(table==='training_leads')return 'training-admin.html';
    const e = encodeURIComponent(id);
    return table === 'businesses' ? 'businesses.html?open=' + e : table === 'leads' ? 'leads.html?open=' + e : 'brokers.html';
  }
  function fmtPhone(e164) {
    const raw=String(e164 || '');
    if(!raw)return '';
    const d=normalize077(raw);
    if(d&&/^972(?:[57]\d{8}|[23489]\d{7})$/.test(d)){
      const local='0'+d.slice(3), n=local.length===10?3:2;
      return local.slice(0,n)+'-'+local.slice(n);
    }
    if(d)return '+'+d;
    return /^[1-9]\d{7,14}$/.test(raw)?'+'+raw:raw;
  }
  function fmtTime(iso, now) {
    if (!iso) return '';
    const d = new Date(iso), n = now || new Date();
    const sameDay = d.toDateString() === n.toDateString();
    const opts = sameDay ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' };
    return d.toLocaleString('he-IL', Object.assign({ timeZone: 'Asia/Jerusalem' }, opts));
  }
  function isPdf(m) { return !!m && (m.media_mime === 'application/pdf' || /\.pdf$/i.test(m.media_filename || '')); }
  function isImage(m) { return !!m && /^image\//.test(m.media_mime || ''); }
  function messageTime(m) { return m.received_at || m.sent_at || m.created_at; }
  // «אשר כהסכם חתום» is offered only for a received PDF that is stored, on a card that is not yet green.
  function canConfirmAgreement(m, rec, mayConfirm) {
    return !!mayConfirm && !!m && m.direction === 'inbound' && !!m.storage_path && isPdf(m) && !m.agreement_confirmed_at
      && !!rec && rec.agreement_status !== 'יש הסכם חתום';
  }
  function conversationTitle(c) {
    return c.record_label || c.profile_name || fmtPhone(c.phone_e164);
  }
  // Template parameters the CRM fills by itself (the server rebuilds them from the record anyway).
  const AUTO_PARAMS = new Set(['first_name', 'client_number', 'agreement_number', 'agreement_kind']);
  function editableParams(t) { return (t.params || []).filter(p => !AUTO_PARAMS.has(p.key)); }
  function needsUrlTarget(t) { return !!t.url_button && !/^bsd_(agreement_to_sign|signing_reminder)$/.test(t.name); }
  function uuid() {
    if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID();
    const b = root.crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  function normalize077(raw) {
    const value=String(raw??'').replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').trim();
    if(!/^\+?[0-9().\p{Zs}\u2010-\u2015-]+$/u.test(value))return null;
    const intl=value.startsWith('+')||value.startsWith('00');
    let d=value.replace(/\D/g,'');
    if(d.startsWith('00'))d=d.slice(2);
    else if(!intl&&d.startsWith('0'))d='972'+d.slice(1);
    d=d.replace(/^9720/,'972');
    if(d.startsWith('972'))return /^972(5\d{8}|[2-489]\d{7}|7\d{8})$/.test(d)?d:null;
    return intl&&/^[1-9]\d{7,14}$/.test(d)?d:null;
  }
  const pure = { normalize077, errorText, windowState, statusIcon, recordHref, fmtPhone, fmtTime, isPdf, isImage, messageTime, canConfirmAgreement,
    conversationTitle, editableParams, needsUrlTarget, uuid, KIND };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }

  // ---------------- browser-only ----------------
  function cfg() { return root.BSD_CONFIG || {}; }
  function enabled() { return cfg().WHATSAPP_API_UI === true; }
  function fnUrl() { return cfg().WHATSAPP_SEND_URL || (String(cfg().SUPABASE_URL || '').replace(/\/+$/, '') + '/functions/v1/whatsapp-send'); }
  function profile() {
    try { if (typeof CURRENT_PROFILE !== 'undefined' && CURRENT_PROFILE) return CURRENT_PROFILE; } catch (_) {}
    try { const s = JSON.parse(localStorage.getItem('bsd-crm-profile-v2') || 'null'); return s && s.profile; } catch (_) { return null; }
  }
  function isManager() { const p = profile(); return !!p && (p.role === 'admin' || p.role === 'manager'); }
  function mayConfirm() { const p = profile(); return !!p && p.status === 'active' && (p.role === 'admin' || p.role === 'manager' || p.can_send_agreement === true); }
  const SEND_ACTIONS = new Set(['send_template', 'send_agreement', 'send_text', 'send_document', 'send_direct']);

  async function call(action, payload, options = {}) {
    try {
      const sb = root.supabaseClient;
      const { data, error } = await sb.auth.getSession();
      const token = data && data.session && data.session.access_token;
      if (error || !token) return { ok: false, error: 'unauthorized' };
      const body = Object.assign({ action }, payload || {});
      if (SEND_ACTIONS.has(action) && !body.client_request_id) body.client_request_id = uuid();
      const r = await fetch(fnUrl(), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: cfg().SUPABASE_PUBLISHABLE_KEY },
        body: JSON.stringify(body), signal: typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(45000):undefined });
      const j = await r.json().catch(() => ({ ok: false, error: 'bad_response' }));
      if(r.ok&&action.startsWith('send_')&&!options.deferReceipt){
        try{root.BSDWhatsApp?.delivery?.afterSend(j)}catch(e){console.warn('077 delivery view unavailable',e.message)}
      }
      return Object.assign({ httpStatus: r.status }, j);
    } catch (e) { return { ok: false, error: 'network', detail: e && e.message }; }
  }
  async function openMedia(messageId, download) {
    const w = download ? null : root.open('', '_blank');
    const r = await call('media_url', { message_id: messageId, download: !!download });
    if (!r.ok || !r.url) { if (w) w.close(); throw new Error(errorText(r.error)); }
    if (w) w.location.href = r.url; else root.location.href = r.url;
  }
  // Upload a CRM file for sending: signed upload URL from the server (path inside whatsapp-outbound/<conversation>/).
  async function uploadForSend(target, file) {
    const r = await call('upload_url', Object.assign({ filename: file.name }, target));
    if (!r.ok) throw new Error(errorText(r.error));
    const up = await root.supabaseClient.storage.from(cfg().STORAGE_BUCKET || 'business-files').uploadToSignedUrl(r.path, r.token, file, { contentType: file.type || 'application/octet-stream' });
    if (up.error) throw new Error('העלאת הקובץ נכשלה: ' + up.error.message);
    return { storage_path: r.path, filename: r.filename, conversation_id: r.conversation_id };
  }
  // «אשר כהסכם חתום»: exactly the existing manual path (same storage key, same RPC, same green trigger) + a stamp.
  async function confirmAgreement(message, table, recordId) {
    const p = profile();
    if (!p) throw new Error('יש להתחבר מחדש');
    const r = await call('media_url', { message_id: message.id });
    if (!r.ok || !r.url) throw new Error(errorText(r.error));
    const res = await fetch(r.url);
    if (!res.ok) throw new Error('הורדת הקובץ נכשלה');
    const blob = await res.blob();
    if (blob.size > 20 * 1024 * 1024) throw new Error('הקובץ גדול מדי (מקסימום 20MB)');
    const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
    if (String.fromCharCode.apply(null, head) !== '%PDF-') throw new Error('הקובץ אינו PDF תקין');
    const file = new File([blob], message.media_filename || 'agreement.pdf', { type: 'application/pdf' });
    const path = `agreements/${table}/${recordId}.pdf`;
    const check=await root.supabaseClient.from(table).select('agreement_pdf_path,agreement_status').eq('id',recordId).single();
    if(check.error||!check.data||check.data.agreement_pdf_path||check.data.agreement_status==='יש הסכם חתום')throw Error('יש לבדוק את הכרטיס ולהעלות גרסה נוספת מתוך אזור ההסכמים כדי לשמור על הגרסה הקודמת');
    const up = await root.bsdUploadFile(cfg().STORAGE_BUCKET, path, file, { contentType: 'application/pdf', upsert: false });
    if (up.error) throw new Error('שגיאה בהעלאת הקובץ: ' + up.error.message);
    const s = await root.supabaseClient.rpc('save_manual_signed_agreement', { p_table_name: table, p_record_id: recordId, p_path: path, p_uploaded_by: p.id });
    if (s.error) throw new Error('הקובץ הועלה אך השיוך לכרטיס נכשל: ' + s.error.message);
    if(root.BSDAgreements)await root.BSDAgreements.recordManualVersion(table,recordId,file).catch(()=>{});
    const m = await root.supabaseClient.rpc('wa_mark_document_confirmed', { p_message_id: message.id, p_table: table, p_record_id: recordId });
    if (m.error) console.warn('wa_mark_document_confirmed', m.error.message); // the card is already green; the stamp is informational
    return true;
  }
  let templatesCache = null;
  async function templates() {
    const r = await call('list_templates');
    if (!r.ok) throw new Error(errorText(r.error));
    return Array.isArray(r.templates)?r.templates:[];
  }
  function esc(s) { return s === undefined || s === null ? '' : String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function toast(msg) { if (typeof root.toast === 'function') root.toast(msg); else root.alert(msg); }

  // Template picker for linked conversations and cards. The chosen phone determines the upload folder.
  async function templateDialog(target, opts) {
    opts = opts || {};
    if(!target.record) throw new Error(errorText("record_required_for_template"));
    const list = (await templates()).filter(t => !opts.only || opts.only.includes(t.name)).filter(t => t.name !== 'bsd_agreement_to_sign' && t.name !== 'bsd_agreement_signed_copy');
    if(!list.length)throw Error('אין כרגע תבנית מאושרת מתאימה לנמען');
    const ov = document.createElement('div');
    ov.className = 'bsd-wa-overlay';
    ov.innerHTML = `<div class="bsd-wa-dialog" role="dialog" aria-modal="true"><h3>שליחת תבנית מאושרת</h3>
      <select class="bsd-wa-tpl">${list.map(t => `<option value="${esc(t.name)}">${esc(t.description)}${t.category === 'MARKETING' ? ' (פרסומת)' : ''}</option>`).join('')}</select>
      <div class="bsd-wa-tpl-body"></div><div class="bsd-wa-tpl-fields"></div>
      <div class="bsd-wa-actions"><button type="button" class="btn btn-primary bsd-wa-go">שליחה</button> <button type="button" class="btn btn-ghost bsd-wa-cancel">ביטול</button></div></div>`;
    document.body.appendChild(ov);
    const sel = ov.querySelector('.bsd-wa-tpl'), fields = ov.querySelector('.bsd-wa-tpl-fields'), bodyEl = ov.querySelector('.bsd-wa-tpl-body');
    const draw = () => {
      const t = list.find(x => x.name === sel.value); if (!t) return;
      bodyEl.textContent = t.body;
      fields.innerHTML = editableParams(t).map(p => p.options
        ? `<label>${esc(p.label)}<select data-k="${esc(p.key)}">${Object.entries(p.options).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}</select></label>`
        : `<label>${esc(p.label)}<input data-k="${esc(p.key)}" maxlength="${p.max}" ${/date/.test(p.key) ? 'placeholder="dd.mm.yyyy"' : ''}></label>`).join('')
        + (needsUrlTarget(t) ? `<label>קישור יעד (אתר BSD בלבד)<input data-url="1" dir="ltr" placeholder="https://www.bsd-bbi.co.il/..."></label>` : '')
        + (t.header === 'DOCUMENT' ? `<label>קובץ PDF לצירוף<input type="file" data-file="1" accept="application/pdf"></label>` : '');
    };
    if(list.some(t=>t.name==='bsd_lead_followup'))sel.value='bsd_lead_followup';
    sel.addEventListener('change', draw); draw();
    return new Promise(resolve => {
      ov.querySelector('.bsd-wa-cancel').onclick = () => { ov.remove(); resolve(null); };
      ov.querySelector('.bsd-wa-go').onclick = async (ev) => {
        const btn = ev.currentTarget; btn.disabled = true;
        try {
          const t = list.find(x => x.name === sel.value);
          const values = {};
          fields.querySelectorAll('[data-k]').forEach(el => { values[el.dataset.k] = el.value.trim(); });
          if(!t)throw Error(errorText('template_not_ready'));
          const url=fields.querySelector('[data-url]')?.value.trim();
          const f=fields.querySelector('[data-file]'),file=f?.files[0];
          if(f&&!file)throw Error('יש לבחור קובץ');
          const choice=await root.BSDWhatsApp.pickRecipient(target.record,{
            phone:target.phone,title:t.description,preview:t.body.replace(/\{\{(\d+)\}\}/g,(_,num)=>{
              const param=t.params[Number(num)-1],value=values[param?.key];
              return param?.options?.[value]||value||'['+(param?.label||'פרטי הכרטיס')+']';
            }),heOnly:true,marketing:t.category==='MARKETING',manualTemplate:t.name,template:t.name
          });
          if(!choice){btn.disabled=false;return}
          const payload = {template:t.name,values,...choice.target};
          if(url)payload.url_target=url;
          if(file)payload.document=await uploadForSend(choice.target,file);
          payload.client_request_id=uuid();
          const r = await call('send_template', payload);
          if(!r.ok||r.duplicate){
            const uncertain=r.duplicate||['uncertain','network','bad_response'].includes(r.error);
            if(uncertain){toast(errorText(r.duplicate?'duplicate':r.error));ov.remove();resolve(null);return;}
            throw new Error(errorText(r.error));
          }
          if(r.simulated){toast('בדיקה בלבד. לא נשלחה הודעה בפועל.');ov.remove();resolve(null);return;}
          toast('הבקשה התקבלה אצל הספק. יש לבדוק אישור מסירה.'); ov.remove(); resolve(r);
        } catch (e) { toast(e.message); btn.disabled = false; }
      };
    });
  }
  function injectStyles() {
    if (document.getElementById('bsd-wa-styles')) return;
    const s = document.createElement('style'); s.id = 'bsd-wa-styles';
    s.textContent = `.bsd-wa-overlay{position:fixed;inset:0;background:rgba(14,27,52,.45);z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px}
.bsd-wa-dialog{background:#fff;border-radius:14px;max-width:520px;width:100%;padding:18px 20px;max-height:90vh;overflow:auto;direction:rtl}
.bsd-wa-dialog h3{margin:0 0 10px;color:#0e1b34}.bsd-wa-dialog select,.bsd-wa-dialog input{width:100%;padding:8px;border:1px solid #d8d3c4;border-radius:8px;font-family:inherit;margin-top:4px}
.bsd-wa-dialog label{display:block;margin-top:10px;font-size:.85rem;color:#444}.bsd-wa-tpl-body{background:#f6f4ee;border-radius:8px;padding:10px;margin-top:10px;font-size:.85rem;white-space:pre-wrap}
.bsd-wa-actions{margin-top:14px;display:flex;gap:8px}.bsd-wa-box{border:1px solid #d9e8dc;background:#f7fbf7;border-radius:12px;padding:12px 14px;margin:10px 0}
.bsd-wa-box h4{margin:0 0 8px;font-size:.92rem;color:#14532d}.bsd-wa-chip{display:inline-block;border-radius:10px;padding:2px 8px;font-size:.72rem;font-weight:700;background:#e7efe8;color:#14532d;margin-inline-start:6px}
.bsd-wa-chip.off{background:#eee;color:#555}.bsd-wa-tl{max-height:280px;overflow:auto;margin:8px 0;display:flex;flex-direction:column;gap:6px}
.bsd-wa-msg{max-width:85%;padding:7px 10px;border-radius:10px;font-size:.82rem;white-space:pre-wrap;word-break:break-word}
.bsd-wa-msg.in{align-self:flex-end;background:#fff;border:1px solid #e5e1d6}.bsd-wa-msg.out{align-self:flex-start;background:#dcf3e1}
.bsd-wa-meta{font-size:.68rem;color:#888;margin-top:2px}.bsd-wa-doc{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:4px}
.bsd-wa-doc a{color:#1f5fbf;cursor:pointer}.bsd-wa-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}`;
    document.head.appendChild(s);
  }

  root.BSDWhatsApp = Object.assign({}, pure, { enabled, call, openMedia, uploadForSend, confirmAgreement, templates, templateDialog, injectStyles,
    isManager, mayConfirm, profile, esc, toast });
})(typeof window !== 'undefined' ? window : globalThis);

(function(W){
 if(!W)return;
 const active=new Set();
 const titles={broker_followup:'בקשת עדכון על עסקאות',anonymous:'תקצירים אנונימיים בלבד למתווך',portal:'הפעלת פורטל בעל העסק',pdf:'מסמכי PDF',signed:'עותק ההסכם החתום',sale:'תיק מכירה',broker:'הסכם מתווך לחתימה',vip:'קישור לכניסת VIP ללא סיסמה',text:'הודעה',presentations:'מצגות אנונימיות'};
 const messages={stale_broker_preview:'הברכה או פרטי המתווך השתנו. יש לבדוק את התצוגה ולנסות שוב.',template_not_ready:'תבנית השירות עדיין לא זמינה. אפשר לשלוח לאחר שהלקוח יכתוב ל 077, או לבחור בערוץ אחר.',signed_agreement_required:'נדרש הסכם חתום בכרטיס העסק',portal_blocked:'חשבון הפורטל חסום או אינו זמין',vip_inactive:'אין חשבון VIP פעיל',broker_blocked:'כרטיס המתווך אינו פעיל',forbidden_document:'אין הרשאה לשלוח את הקבצים לנמען זה. יש לבדוק גם את סטטוס ההסכם.',sent_not_saved:'ההודעה הועברה לספק אך הקישור לא הופעל. יש לבדוק את הכרטיס לפני ניסיון נוסף.',duplicate:'בקשה קודמת כבר נקלטה. יש לבדוק את השיחה.',uncertain:'אין אישור מהספק. יש לבדוק בשיחה לפני ניסיון נוסף.'};
 const fail=code=>{throw Error(messages[code]||W.errorText(code))};
 // Use the same destination for preflight, uploads and dispatch. No state survives closing this dialog.
 W.pickRecipient=async function(record,opts={}){
  const request=opts.request||W.call;
  const initial=await request('status',{record});
  if(!initial?.ok||!initial.record)fail(initial?.error||'phone_check_failed');
  const saved=initial.record;
  if(saved.opted_out)fail('opted_out');
  if(!initial.configured||!['live','dry_run'].includes(initial.mode))fail('disabled');
  if(document.querySelector?.('dialog.wa077-recipient[open]'))return null;
  const d=document.createElement('dialog');
  d.dir='rtl';d.className='wa077-recipient';
  d.setAttribute('aria-label','אישור נמען בוואטסאפ 077');
  d.style.cssText='max-width:min(450px,94vw);width:94vw;box-sizing:border-box;padding:20px;margin:auto;max-height:92dvh;overflow:auto;background:white;color:#142942;font:17px/1.45 Arial;border:none;border-radius:16px;box-shadow:0 12px 64px #0005;overflow-wrap:anywhere';
  d.innerHTML='<form method="dialog" style="display:grid;gap:12px;grid-template-columns:minmax(0,1fr)">'+
   '<strong>WhatsApp 077 · '+W.esc(opts.title||'שליחה')+'</strong>'+
   '<div>'+W.esc(saved.name||'')+(saved.phone?' · בכרטיס <bdi dir="ltr">'+W.esc(W.fmtPhone(saved.phone))+'</bdi>':' · אין מספר תקין בכרטיס')+'</div>'+
   '<label style="color:#142942;font:inherit">מספר לשליחה'+
   '<input type="tel" dir="ltr" inputmode="tel" autocomplete="off" required placeholder="05X XXX XXXX" style="display:block;box-sizing:border-box;width:100%;padding:10px;border:1px solid #64748b;border-radius:9px;background:white;color:#142942;font:20px Arial;margin-top:4px"></label>'+
   '<div data-preview style="white-space:pre-wrap;max-height:20dvh;overflow:auto;font-size:16px"></div>'+
   '<label>שפת ההודעה <select style="min-height:44px;font:inherit"><option value="he">עברית</option><option value="en">English</option></select></label>'+
   '<small role="status" style="font-size:16px"></small>'+
   '<label style="font:inherit;color:#142942;cursor:pointer"><input type="checkbox" style="width:21px;height:21px;vertical-align:middle" required> '+(opts.marketing?'וידאתי שהמספר שייך ללקוח ושהסכים לקבל בו הודעות שיווקיות בנושא זה':'וידאתי שהמספר שייך ללקוח ושהוא ביקש לקבל בו את התוכן הזה')+'</label>'+
   '<div style="display:flex;gap:10px;flex-wrap:wrap"><button type="submit" value="ok" disabled style="background:#096044;color:white;border:0;border-radius:10px;font:inherit;padding:12px 16px">שליחה דרך 077</button>'+
   '<button type="button" value="cancel" style="padding:10px 16px;font:inherit;color:#142942;background:#f1f5f9;border:0;border-radius:10px">ביטול</button></div></form>';
  const el=s=>d.querySelector(s),tel=el('input[type=tel]'),lang=el('select'),consent=el('input[type=checkbox]');
  const send=el('button'),note=el('small'),preview=el('[data-preview]');
  preview.textContent=opts.preview||'';preview.hidden=!preview.textContent;
  tel.value=opts.phone==null?(saved.phone?'+'+saved.phone:''):String(opts.phone);
  lang.parentElement.hidden=!opts.localized;
  lang.value=saved.language==='en'||opts.language==='en'?'en':'he';
  let checked=null,seq=0,timer,selection=null;
  function show(msg,error=true){
   send.disabled=error;send.style.opacity=error?'.55':'1';
   note.style.color=error?'#96251c':'#07523c';note.textContent=msg;
  }
  function state(){
   if(!checked)return;
   const r=checked.record;
   if(r.opted_out)return show(W.errorText('opted_out'));
   if(!checked.configured||!['live','dry_run'].includes(checked.mode))return show(W.errorText('disabled'));
   if(checked.mode==='dry_run'&&!checked.test_allowed)return show(W.errorText('dry_run_number_not_allowed'));
   if(opts.heOnly&&r.language==='en')return show(W.errorText('english_only'));
   if(opts.manualTemplate&&opts.manualTemplate!=='bsd_signing_reminder'){
     if(opts.marketing&&!r.marketing_opt_in)return show(W.errorText('no_marketing_consent'));
     if(!opts.marketing&&!r.opt_in&&r.channel!=='api')return show('אין בכרטיס הסכמה להודעות שירות. אפשר לבקש מהלקוח לכתוב ל 077 כדי להשיב לו.');
     if(opts.marketing&&r.channel!=='api')return show(W.errorText('record_not_on_api_channel'));
   }
   if(opts.window&&!r.window_open)return show('למספר הזה אין שיחה פעילה ב 24 השעות האחרונות. אפשר לשלוח תבנית מאושרת או להמתין להודעה מהלקוח.');
   if(opts.template&&!checked.ready?.includes(opts.template))return show(messages.template_not_ready);
   if(opts.localized&&!r.window_open&&!checked.ready?.includes('bsd_'+(opts.portal?'portal_requested':'documents')+'_'+lang.value))return show(messages.template_not_ready);
   const changed=r.corrected?'המספר תוקן לשליחה זו בלבד. הטלפון בכרטיס יישאר ללא שינוי. ':'';
   const details=opts.portal?'קישור אישי ל 24 שעות. הגדרת סיסמה חדשה תחליף את הקודמת.':opts.localized?'קישור אישי לקבצים בתוקף לשעה.':'';
   show(changed+'ההודעה תישלח למספר ⁦+'+r.phone+'⁩. '+details+(r.language==='en'?' הנמען באנגלית בלבד. יש לבדוק גם את התוכן בקבצים.':'')+(!consent.checked?' יש לסמן את אישור הנמען כדי להפעיל את השליחה.':''),!consent.checked);
  }
  function changed(immediate=false){
   const rev=++seq;
   clearTimeout(timer);checked=null;consent.checked=false;consent.disabled=true;
   const value=tel.value;
   const digits=W.normalize077(value);
   if(!digits)return show(W.errorText('bad_phone'));
   show('בודק את מספר היעד…');
   const verify=async()=>{
    try{
     const st=digits===saved.phone?initial:await request('status',{record,phone:'+'+digits,check_phone:true,checked_card_phone:saved.phone||null});
     if(seq!==rev||tel.value!==value)return;
     if(!st?.ok)return show(W.errorText(st?.error||'phone_check_failed'));
     if(st.record?.phone!==digits || (digits!==saved.phone && typeof st.record.corrected!=='boolean'))return show(W.errorText('phone_check_failed'));
     checked=st;
     lang.disabled=st.record.language==='en';
     if(lang.disabled)lang.value='en';
     consent.disabled=false;
     state();
    }catch{if(seq===rev)show(W.errorText('phone_check_failed'))}
   };
   if(immediate||digits===saved.phone)verify();else timer=setTimeout(verify,350);
  }
  tel.oninput=()=>changed();lang.onchange=()=>{consent.checked=false;state()};consent.onchange=state;
  return new Promise(resolve=>{
   el('[value=cancel]').onclick=()=>d.close();
   el('form').onsubmit=e=>{
    e.preventDefault();
    const r=checked?.record;
    if(selection||!r||send.disabled||!consent.checked||W.normalize077(tel.value)!==r.phone)return;
    const phone='+'+r.phone;
    const target={record,phone,checked_card_phone:saved.phone||null,confirmed_service:true};
    if(r.corrected)target.confirmed_phone=phone;
    if(opts.marketing)target.confirmed_marketing=true;
    selection={target,language:lang.value,status:checked};
    send.disabled=true;d.close();
   };
   d.onclose=()=>{seq++;clearTimeout(timer);d.remove();resolve(selection)};
   document.body.append(d);d.showModal();changed(true);
  });
 };
 W.sendPackage=async function(record,purpose,extras={}){
  const key=record.table+record.id;
  if(active.has(key))return false;
  active.add(key);
  try{
   const files=extras.files||[],names=extras.names||files.map(f=>f.name);
   if(['pdf','anonymous'].includes(purpose)&&(!files.length||files.length>12||files.some(f=>!f.size||f.size>16000000||f.type!=='application/pdf')))throw Error('יש לבחור עד 12 קובצי PDF תקינים עד 16 מגה לכל קובץ');
   if(purpose==='anonymous'&&!confirm('האם בדקת שכל התקצירים אנונימיים וללא פרטים מזהים או נתוני רווח?'))return false;
   if(purpose==='text'&&extras.text?.length>1600)throw Error('ההודעה ארוכה מדי. יש לקצר עד 1600 תווים או לצרף מסמך');
   if(purpose==='text'&&!extras.text?.trim())throw Error('ההודעה ריקה');
   const choice=await W.pickRecipient(record,{
    title:titles[purpose],phone:extras.phone,language:extras.language,
    preview:extras.text||names.join('\n')||(extras.file_ids?extras.file_ids.length+' קבצים שנבחרו':''),
    localized:!['text','broker','vip','broker_followup'].includes(purpose),portal:purpose==='portal',
    heOnly:['broker','vip','broker_followup'].includes(purpose),window:purpose==='text',
    template:purpose==='broker_followup'?'bsd_broker_deal_status_he':null
   });
   if(!choice)return false;
   const {target,language}=choice,client_request_id=W.uuid();
   const documents=[];
   for(const f of files)documents.push(await W.uploadForSend(target,f));
   const res=await W.call(purpose==='text'?'send_text':'send_package',{...target,client_request_id,purpose,confirmed_service:true,documents,language,business_id:extras.business_id,business_ids:extras.business_ids,deal_subject:extras.deal_subject,file_ids:extras.file_ids,code:extras.code,text:extras.text});
   if(!res.ok||res.simulated||res.duplicate)fail(res.duplicate?'duplicate':['bad_response','network'].includes(res.error)?'uncertain':res.error);
   if(!W.delivery||!res.id)alert('הבקשה התקבלה אצל הספק. אישור מסירה יופיע בשיחת 077 בכרטיס.');
   return true;
  }catch(error){alert(error.message);return false}finally{active.delete(key)}
 };
})(typeof window==='undefined'?null:window.BSDWhatsApp);
