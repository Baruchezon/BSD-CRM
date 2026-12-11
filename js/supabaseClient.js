// BSD CRM - אתחול חיבור ל-Supabase
// טוען את ספריית supabase-js מ-CDN ויוצר לקוח יחיד לשימוש בכל האפליקציה.

// 18.11.2026: הגדרות ההתחברות נכתבות במפורש (אלה גם ברירות המחדל של supabase-js).
// לא משנים storageKey - שינוי שלו היה מנתק את כל המשתמשים.
window.supabaseClient = window.supabase.createClient(
  window.BSD_CONFIG.SUPABASE_URL,
  window.BSD_CONFIG.SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

// עוזר גלובלי לבדיקת שגיאות Supabase בצורה אחידה
function handleSupabaseError(error, contextMsg) {
  if (error) {
    console.error(contextMsg || "Supabase error:", error);
    return true;
  }
  return false;
}

// 11.12.2026 Connect360 International: interface language / direction / display currency.
// Loaded async and isolated: if it fails, nothing else on the page is affected. Hebrew users see no change.
(function () {
  try {
    if (window.BSDI18N || document.getElementById('bsd-i18n-loader')) return;
    var me = document.currentScript && document.currentScript.src;
    var base = me ? me.replace(/supabaseClient\.js.*$/, '') : 'js/';
    window.BSD_I18N_BASE = base;
    var s = document.createElement('script');
    s.id = 'bsd-i18n-loader';
    s.async = true;
    s.src = base + 'i18n.js?v=202612111315';
    (document.head || document.documentElement).appendChild(s);
  } catch (e) {}
})();
