// Seller portal invitation text (WhatsApp / email). Shared by the business card
// and the portal management screen. Since 04.10.2026 (v2) the message carries a
// username and a random password created by the server. The password exists
// only in this generated text; the server keeps a one-way hash. The seller is
// told to log in ONLY through the BSD website button.
(()=>{'use strict';
const SITE='www.bsd-bbi.co.il';
function message(d){
 const first=String(d.name||'').trim().split(/[\s+,;/|%]+/u)[0];
 const name=/^\p{L}[\p{L}\p{M}'’״׳-]*$/u.test(first)?first:'';
 return [
  `שלום${name?' '+name:''},`,
  'תודה על האמון ועל שיתוף הפעולה. אנחנו ב-BSD מלווים אותך לאורך כל תהליך מכירת העסק.',
  'פתחנו עבורך אזור אישי מאובטח, שבו אפשר לצפות במסמכים ובעדכונים של העסק שלך.',
  '',
  'איך נכנסים:',
  `1. נכנסים לאתר ${d.site||SITE}`,
  '2. לוחצים בראש העמוד על הכפתור הכחול «פורטל בעלי עסקים»',
  '3. מזינים את שם המשתמש והסיסמה:',
  `שם משתמש: ${d.username}`,
  `סיסמה: ${d.password}`,
  '',
  'הפרטים אישיים, נא לא להעביר אותם לאחרים. אפשר להחליף את הסיסמה בכל עת בתוך האזור האישי («החלפת סיסמה»).',
  '',
  `לכל שאלה נשמח לעזור${d.contact_phone?' בטלפון '+d.contact_phone:''}.`,
  'בברכה,',
  'צוות BSD',
  'מחברים עסקים להזדמנויות'
 ].join('\n');
}
const subject='האזור האישי שלך ב-BSD: פרטי כניסה';
// 15.12.2026 (Baruch, «מאשר, באנגלית»): owners whose card says English (d.language==='en', sent by
// the server from businesses.owner_language) get the same message in English, with a direct link to
// the portal that opens in English. Hebrew owners: the text above, unchanged.
function messageEn(d){
 const name=/^[A-Za-z][A-Za-z'’-]{1,40}$/.test(String(d.name_latin||''))?d.name_latin:'';
 const intl=p=>{const n=String(p||'').replace(/\D/g,'');return n==='0774446707'||n==='972774446707'?'+972 77-444-6707':String(p||'');};
 return [
  `Hello${name?' '+name:''},`,
  'Thank you for your trust and cooperation. At BSD we are with you throughout the whole process of selling your business.',
  'We have opened a secure personal area for you, where you can see your business documents and updates.',
  '',
  'How to sign in:',
  `1. Open your personal area: ${d.portal_link||'https://baruchezon.github.io/BSD-CRM/portal/?lang=en'}`,
  '2. Enter your username and password:',
  `Username: ${d.username}`,
  `Password: ${d.password}`,
  '',
  'These details are personal, please do not share them. You can change your password at any time inside your personal area ("Change password").',
  '',
  `We are happy to help with any question${d.contact_phone?' at '+intl(d.contact_phone):''}.`,
  'Best regards,',
  'The BSD team',
  'Connecting businesses with opportunities'
 ].join('\n');
}
const textOf=d=>d&&d.language==='en'?messageEn(d):message(d);
function waNumber(phone){const n=String(phone||'').replace(/\D/g,'');return n.startsWith('0')?'972'+n.slice(1):n;}
// Hebrew owners: Israeli numbers only (unchanged). English owners: any full international number.
function waUrl(d){const n=waNumber(d.phone);const ok=/^972\d{8,9}$/.test(n)||(d&&d.language==='en'&&/^[1-9]\d{9,14}$/.test(n));return ok?'https://wa.me/'+n+'?text='+encodeURIComponent(textOf(d)):'';}
window.BSDPortalInvite={message:textOf,subject,waNumber,waUrl};
})();
