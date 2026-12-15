// Seller-portal login email (08.10.2026, Baruch's wording decision): link to the BSD
// website, press the «פורטל בעלי עסקים» button, username and the NEW password issued
// for this send. Ends with the approved BSD signature (Baruch, 09.10.2026: «צוות BSD /
// משביחים עסקים, מחברים הזדמנויות, מובילים עסקאות / info@bsd-bbi.co.il | www.bsd-bbi.co.il», no logo).
// Built only in memory for one send; never stored or logged.
export const ACCESS_EMAIL_SUBJECT = 'האזור האישי שלך ב-BSD: פרטי כניסה';
const SITE = 'www.bsd-bbi.co.il';
const SITE_URL = 'https://www.bsd-bbi.co.il/';
type Data = {name?: string | null; username: string; password: string; phone?: string | null};
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]!));
// 25.11.2026: Personal greeting only; never include surname or CRM annotations.
export function portalFirstName(value: unknown, businessName?: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw || raw === String(businessName ?? '').trim()) return '';
  const first = raw.split(/[\s+,;/|%]+/u)[0];
  return /^\p{L}[\p{L}\p{M}'’״׳-]*$/u.test(first) ? first : '';
}
export function accessEmailText(d: Data): string {
  const name = portalFirstName(d.name);
  return [
    `שלום${name ? ' ' + name : ''},`,
    '',
    'תודה על האמון ועל שיתוף הפעולה. פתחנו עבורך אזור אישי מאובטח ב-BSD, שבו אפשר לראות את המסמכים, העדכונים ודוחות הפרסום של העסק שלך, וגם איפה העסק מופץ.',
    '',
    'באזור האישי אפשר לעקוב באופן שוטף אחרי כל הפרסומים, החשיפה והפעילות סביב העסק שלך.',
    '',
    'איך נכנסים:',
    `1. נכנסים לאתר BSD בכתובת ${SITE_URL}`,
    '2. לוחצים בראש העמוד על הכפתור הכחול «פורטל בעלי עסקים»',
    '3. מזינים את שם המשתמש והסיסמה:',
    `   שם משתמש: ${d.username}`,
    `   סיסמה: ${d.password}`,
    '',
    'הפרטים אישיים, נא לא להעביר אותם לאחרים. אפשר להחליף את הסיסמה בכל עת בתוך האזור האישי («החלפת סיסמה»).',
    `אם הכניסה לא מצליחה, נשמח לעזור${d.phone ? ' בטלפון ' + d.phone : ''}.`,
    '',
    'בברכה,',
    'צוות BSD',
    'משביחים עסקים, מחברים הזדמנויות, מובילים עסקאות',
    'info@bsd-bbi.co.il | www.bsd-bbi.co.il',
  ].join('\n');
}
// Hebrew copy shows 077-444-6707. The call link uses the international form.
function contactTelHref(display: string, escaped: string): string {
  const digits = display.replace(/\D/g, '');
  if (digits === '0774446707' || digits === '972774446707') return 'tel:+972774446707';
  return 'tel:' + escaped;
}
export function accessEmailHtml(d: Data): string {
  const name = portalFirstName(d.name), rawPhone = String(d.phone || ''), phone = esc(rawPhone);
  const tel = contactTelHref(rawPhone, phone);
  const step = (n: number, html: string) => `<tr><td style="width:30px;vertical-align:top;padding:6px 0"><span style="display:inline-block;width:24px;height:24px;line-height:24px;border-radius:50%;background:#0f2a44;color:#fff;text-align:center;font-weight:700;font-size:13px">${n}</span></td><td style="padding:6px 8px 6px 0;font-size:15px;line-height:1.6;color:#1f2d3d">${html}</td></tr>`;
  const cred = (k: string, v: string) => `<tr><td style="padding:6px 0;font-size:15px;color:#4a5a6a;white-space:nowrap">${k}</td><td style="padding:6px 12px 6px 0"><b dir="ltr" style="font-family:Consolas,Menlo,monospace;font-size:18px;letter-spacing:1px;color:#0f2a44">${esc(v)}</b></td></tr>`;
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(ACCESS_EMAIL_SUBJECT)}</title></head>
<body style="margin:0;padding:0;background:#f3f5f8">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5f8;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" dir="rtl" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;border-top:5px solid #c9a854;font-family:Arial,Helvetica,sans-serif;text-align:right">
<tr><td style="padding:22px 26px 0"><h1 style="margin:0 0 6px;font-size:21px;color:#0f2a44">${name ? `שלום ${esc(name)},` : 'שלום,'}</h1>
<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:#1f2d3d">תודה על האמון ועל שיתוף הפעולה. פתחנו עבורך אזור אישי מאובטח ב-BSD, שבו אפשר לראות את המסמכים, העדכונים ודוחות הפרסום של העסק שלך, וגם איפה העסק מופץ.</p>
<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:#1f2d3d">באזור האישי אפשר לעקוב באופן שוטף אחרי כל הפרסומים, החשיפה והפעילות סביב העסק שלך.</p></td></tr>
<tr><td style="padding:0 26px"><div style="background:#f7f9fb;border:1px solid #e3e8ee;border-radius:12px;padding:14px 16px">
<p style="margin:0 0 6px;font-weight:700;color:#0f2a44;font-size:15px">איך נכנסים</p>
<table role="presentation" cellspacing="0" cellpadding="0" width="100%">${step(1, `נכנסים לאתר BSD בכתובת <a href="${SITE_URL}" dir="ltr" style="color:#0f5ea8;font-weight:700;white-space:nowrap">${SITE}</a>`)}${step(2, 'לוחצים בראש העמוד על הכפתור הכחול «פורטל בעלי עסקים»')}${step(3, 'מזינים את שם המשתמש והסיסמה:')}</table>
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:6px 30px 2px 0;background:#ffffff;border:1px dashed #c9a854;border-radius:10px;padding:6px 14px">${cred('שם משתמש:', d.username)}${cred('סיסמה:', d.password)}</table>
</div></td></tr>
<tr><td align="center" style="padding:18px 26px 6px"><a href="${SITE_URL}" style="display:inline-block;background:#0f2a44;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:12px 28px;border-radius:10px">לאתר BSD</a></td></tr>
<tr><td style="padding:10px 26px 0"><p style="margin:0;font-size:14px;line-height:1.7;color:#4a5a6a">הפרטים אישיים, נא לא להעביר אותם לאחרים. אפשר להחליף את הסיסמה בכל עת בתוך האזור האישי («החלפת סיסמה»).</p>
<p style="margin:10px 0 0;font-size:14px;line-height:1.7;color:#4a5a6a">אם הכניסה לא מצליחה, נשמח לעזור${phone ? ` בטלפון <a href="${tel}" dir="ltr" style="color:#0f5ea8;white-space:nowrap">${phone}</a>` : ''}.</p></td></tr>
<tr><td style="padding:18px 26px 22px"><p style="margin:0;font-size:15px;line-height:1.6;color:#1f2d3d">בברכה,<br><b>צוות BSD</b><br><span style="color:#8a6d1f">משביחים עסקים, מחברים הזדמנויות, מובילים עסקאות</span><br><span dir="ltr"><a href="mailto:info@bsd-bbi.co.il" style="color:#0f5ea8;text-decoration:none">info@bsd-bbi.co.il</a> | <a href="${SITE_URL}" style="color:#0f5ea8;text-decoration:none">${SITE}</a></span></p></td></tr>
</table></td></tr></table></body></html>`;
}
// Sender must be an address on the BSD domain (never Resend's shared test sender).
export function bsdSender(from: unknown): string | null {
  const m = /<([^<>\s]+)>\s*$/.exec(String(from ?? '').trim());
  const addr = (m ? m[1] : String(from ?? '').trim()).toLowerCase();
  return /^[a-z0-9._%+-]+@bsd-bbi\.co\.il$/.test(addr) ? addr : null;
}
// Sender of «שליחה במייל»: info@bsd-bbi.co.il (Baruch, 09.10.2026: every email from BSD
// systems goes out as «צוות BSD <info@bsd-bbi.co.il>», replies to info@). The domain was
// verified in Resend on 08.10.2026. Deliberately NOT read from RESEND_FROM_EMAIL
// (shared by other functions). SELLER_PORTAL_MAIL_FROM may override it, but only with
// an @bsd-bbi.co.il address; anything else is ignored and the default is used.
export const PORTAL_MAIL_FROM_DEFAULT = 'info@bsd-bbi.co.il';
export const PORTAL_MAIL_NAME = 'צוות BSD';
// Every portal email also goes as a hidden copy (BCC) to Baruch's BSD mailbox
// (Baruch, 08.10.2026, unchanged on 09.10.2026 when the sender moved to info@).
export const PORTAL_MAIL_BCC = 'baruch@bsd-bbi.co.il';
export function portalMailFrom(override: unknown): string {
  return bsdSender(override) ?? PORTAL_MAIL_FROM_DEFAULT;
}
// 08.10.2026 (Baruch: see the email before it goes, see what went). The preview and the stored
// copy are rendered by the SAME template as the real email; only the password differs: the
// preview shows a placeholder (the real password is created only at send time) and the copy
// kept in audit_log is masked. The real password is never stored, logged or returned.
export const PREVIEW_PASSWORD = 'סיסמה חדשה תיווצר בעת השליחה';
export const PREVIEW_USERNAME = 'ייווצר בעת פתיחת החשבון';
export const MASKED_PASSWORD = '•••••••• (מוסתרת)';
// Resend email ids (uuid-like). Used only to ask Resend for the delivery status.
export const validResendId = (v: unknown) => /^[A-Za-z0-9_-]{1,100}$/.test(String(v ?? ''));
export const validEmail = (v: unknown) => /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[A-Za-z]{2,}$/.test(String(v ?? '').trim());
// ---------------------------------------------------------------------------------------------
// 15.12.2026 (Baruch, approved «מאשר, באנגלית»): English version for owners whose
// businesses.owner_language is 'en'. Same facts, same sender, same BCC and the same audit copy.
// Difference: a direct button to the portal, which opens in English (?lang=en), instead of
// «go to the BSD website and press the Hebrew button». Hebrew owners keep the email above unchanged.
export const ACCESS_EMAIL_SUBJECT_EN = 'Your personal BSD area: sign-in details';
export const PREVIEW_PASSWORD_EN = 'A new password is created when the email is sent';
export const PREVIEW_USERNAME_EN = 'Created when the account is opened';
export const MASKED_PASSWORD_EN = '•••••••• (hidden)';
// First name in Latin letters only (e.g. «מריאנה (מריה-אנה) זוגה – Marianna Zoge» -> Marianna).
export function portalFirstNameLatin(value: unknown, businessName?: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw || raw === String(businessName ?? '').trim()) return '';
  const m = /\b([A-Za-z][A-Za-z'’-]{1,40})\b/.exec(raw);
  return m ? m[1] : '';
}
const intlPhone = (p: string) => { const d = p.replace(/\D/g, ''); return d === '0774446707' || d === '972774446707' ? '+972 77-444-6707' : p; };
export function portalLink(portalUrl: string, lang: string): string {
  const base = String(portalUrl || 'https://baruchezon.github.io/BSD-CRM/portal/').replace(/[#?].*$/, '');
  return `${base}?lang=${lang}`;
}
type DataEn = Data & {portalUrl: string};
export function accessEmailTextEn(d: DataEn): string {
  const name = portalFirstNameLatin(d.name), link = portalLink(d.portalUrl, 'en');
  return [
    `Hello${name ? ' ' + name : ''},`,
    '',
    'Thank you for your trust and cooperation. We have opened a secure personal area for you at BSD, where you can see your business documents, updates and advertising reports, and where your business is being marketed.',
    '',
    'In your personal area you can follow all the advertising, exposure and activity around your business on an ongoing basis.',
    '',
    'How to sign in:',
    `1. Open your personal area: ${link}`,
    '2. Enter your username and password:',
    `   Username: ${d.username}`,
    `   Password: ${d.password}`,
    '',
    'These details are personal, please do not share them. You can change your password at any time inside your personal area ("Change password").',
    `If you have any trouble signing in, we will be happy to help${d.phone ? ' at ' + intlPhone(String(d.phone)) : ''}.`,
    '',
    'Best regards,',
    'The BSD team',
    'Improving businesses, connecting opportunities, leading deals',
    'info@bsd-bbi.co.il | www.bsd-bbi.co.il',
  ].join('\n');
}
export function accessEmailHtmlEn(d: DataEn): string {
  const name = portalFirstNameLatin(d.name), link = esc(portalLink(d.portalUrl, 'en'));
  const rawPhone = String(d.phone || ''), phone = esc(intlPhone(rawPhone)), tel = contactTelHref(rawPhone, esc(rawPhone));
  const step = (n: number, html: string) => `<tr><td style="width:30px;vertical-align:top;padding:6px 0"><span style="display:inline-block;width:24px;height:24px;line-height:24px;border-radius:50%;background:#0f2a44;color:#fff;text-align:center;font-weight:700;font-size:13px">${n}</span></td><td style="padding:6px 0 6px 8px;font-size:15px;line-height:1.6;color:#1f2d3d">${html}</td></tr>`;
  const cred = (k: string, v: string) => `<tr><td style="padding:6px 0;font-size:15px;color:#4a5a6a;white-space:nowrap">${k}</td><td style="padding:6px 0 6px 12px"><b style="font-family:Consolas,Menlo,monospace;font-size:18px;letter-spacing:1px;color:#0f2a44">${esc(v)}</b></td></tr>`;
  return `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(ACCESS_EMAIL_SUBJECT_EN)}</title></head>
<body style="margin:0;padding:0;background:#f3f5f8">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5f8;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" dir="ltr" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;border-top:5px solid #c9a854;font-family:Arial,Helvetica,sans-serif;text-align:left">
<tr><td style="padding:22px 26px 0"><h1 style="margin:0 0 6px;font-size:21px;color:#0f2a44">${name ? `Hello ${esc(name)},` : 'Hello,'}</h1>
<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:#1f2d3d">Thank you for your trust and cooperation. We have opened a secure personal area for you at BSD, where you can see your business documents, updates and advertising reports, and where your business is being marketed.</p>
<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:#1f2d3d">In your personal area you can follow all the advertising, exposure and activity around your business on an ongoing basis.</p></td></tr>
<tr><td style="padding:0 26px"><div style="background:#f7f9fb;border:1px solid #e3e8ee;border-radius:12px;padding:14px 16px">
<p style="margin:0 0 6px;font-weight:700;color:#0f2a44;font-size:15px">How to sign in</p>
<table role="presentation" cellspacing="0" cellpadding="0" width="100%">${step(1, `Press the button <b>«Open my personal area»</b> below (the page opens in English)`)}${step(2, 'Enter your username and password:')}</table>
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:6px 0 2px 30px;background:#ffffff;border:1px dashed #c9a854;border-radius:10px;padding:6px 14px">${cred('Username:', d.username)}${cred('Password:', d.password)}</table>
</div></td></tr>
<tr><td align="center" style="padding:18px 26px 6px"><a href="${link}" style="display:inline-block;background:#0f2a44;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:12px 28px;border-radius:10px">Open my personal area</a></td></tr>
<tr><td style="padding:10px 26px 0"><p style="margin:0;font-size:14px;line-height:1.7;color:#4a5a6a">These details are personal, please do not share them. You can change your password at any time inside your personal area ("Change password").</p>
<p style="margin:10px 0 0;font-size:14px;line-height:1.7;color:#4a5a6a">If you have any trouble signing in, we will be happy to help${phone ? ` at <a href="${tel}" style="color:#0f5ea8;white-space:nowrap">${phone}</a>` : ''}.</p></td></tr>
<tr><td style="padding:18px 26px 22px"><p style="margin:0;font-size:15px;line-height:1.6;color:#1f2d3d">Best regards,<br><b>The BSD team</b><br><span style="color:#8a6d1f">Improving businesses, connecting opportunities, leading deals</span><br><a href="mailto:info@bsd-bbi.co.il" style="color:#0f5ea8;text-decoration:none">info@bsd-bbi.co.il</a> | <a href="${SITE_URL}" style="color:#0f5ea8;text-decoration:none">${SITE}</a></p></td></tr>
</table></td></tr></table></body></html>`;
}
// One switch for the handler: Hebrew stays exactly as before.
export function accessEmailFor(lang: unknown) {
  if (lang === 'en') return {subject: ACCESS_EMAIL_SUBJECT_EN, previewPassword: PREVIEW_PASSWORD_EN, previewUsername: PREVIEW_USERNAME_EN, masked: MASKED_PASSWORD_EN, sender: 'BSD Team',
    name: (owner: unknown, biz: unknown) => portalFirstNameLatin(owner, biz), html: (d: DataEn) => accessEmailHtmlEn(d), text: (d: DataEn) => accessEmailTextEn(d)};
  return {subject: ACCESS_EMAIL_SUBJECT, previewPassword: PREVIEW_PASSWORD, previewUsername: PREVIEW_USERNAME, masked: MASKED_PASSWORD, sender: PORTAL_MAIL_NAME,
    name: (owner: unknown, biz: unknown) => portalFirstName(owner, biz), html: (d: DataEn) => accessEmailHtml(d), text: (d: DataEn) => accessEmailText(d)};
}
