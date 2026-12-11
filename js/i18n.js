// Connect360 International - interface language, direction and display currency (version 1, 11.12.2026)
// Loaded automatically by js/supabaseClient.js on every page. Safe by construction:
//  - Hebrew users (everyone today) see nothing new; the page is never touched while the language is Hebrew.
//  - The language switcher appears only for users marked as test users (profiles.i18n_beta) by an admin.
//  - Switching language never reloads the page: form contents and the current screen stay exactly as they are.
//  - Only fixed interface text that exists in the central dictionary is replaced; business data, form values
//    and anything typed by a user are never altered. Original Hebrew is kept and restored when switching back.
(function () {
  'use strict';
  if (window.BSDI18N) return;
  var HE = /[֐-׿]/;
  var LS_LANG = 'bsd_ui_lang', LS_CUR = 'bsd_display_currency';
  var state = { lang: 'he', dir: 'rtl', currency: 'ILS', languages: [], currencies: [], beta: false, role: null, ready: false };
  var origText = new WeakMap(), setText = new WeakMap();
  var observer = null, applying = false;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function dict() { return window.BSD_I18N_DICT || {}; }

  // translate one Hebrew string; returns null when no translation exists
  function lookup(text, lang) {
    if (!text || lang === 'he' || !HE.test(text)) return null;
    var d = dict(), t = text.trim();
    if (d[t] && d[t][lang]) return text.replace(t, d[t][lang]);
    // keep leading/trailing icons, arrows and punctuation: translate the text between them
    var bare = t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}:.]+$/gu, '');
    if (bare && d[bare] && d[bare][lang]) return text.replace(bare, d[bare][lang]);
    // last resort: only the Hebrew core
    var first = t.search(HE), last = -1;
    for (var i = t.length - 1; i >= 0; i--) { if (HE.test(t[i])) { last = i; break; } }
    var core = t.slice(first, last + 1);
    if (d[core] && d[core][lang]) return text.replace(core, d[core][lang]);
    return null;
  }
  function t(text) { return lookup(text, state.lang) || text; }

  function skip(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentNode) {
      var tag = n.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'CODE' || tag === 'PRE') return true;
      if (n.isContentEditable || (n.hasAttribute && n.hasAttribute('data-no-i18n'))) return true;
    }
    return false;
  }

  function translateTextNode(node, lang) {
    if (!node.parentNode || skip(node.parentNode)) return;
    var cur = node.nodeValue;
    // text changed by the page itself since we last touched it -> it is the new original
    if (!origText.has(node) || (setText.has(node) && setText.get(node) !== cur && origText.get(node) !== cur)) {
      if (!HE.test(cur)) return;
      origText.set(node, cur);
    }
    var orig = origText.get(node);
    var next = lang === 'he' ? orig : (lookup(orig, lang) || orig);
    if (next !== cur) { node.nodeValue = next; }
    setText.set(node, next);
  }

  var ATTRS = ['placeholder', 'title', 'aria-label'];
  function translateAttrs(el, lang) {
    if (skip(el)) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i], key = 'data-i18n-o-' + a;
      var cur = el.getAttribute(a);
      if (cur == null) continue;
      var orig = el.getAttribute(key);
      if (orig == null || (cur !== orig && cur !== (lookup(orig, lang) || orig))) {
        if (!HE.test(cur)) continue;
        orig = cur; el.setAttribute(key, orig);
      }
      var next = lang === 'he' ? orig : (lookup(orig, lang) || orig);
      if (next !== cur) el.setAttribute(a, next);
    }
    if (el.tagName === 'INPUT' && (el.type === 'button' || el.type === 'submit')) {
      var ov = el.getAttribute('data-i18n-o-value');
      if (ov == null && HE.test(el.value)) { ov = el.value; el.setAttribute('data-i18n-o-value', ov); }
      if (ov != null) el.value = lang === 'he' ? ov : (lookup(ov, lang) || ov);
    }
  }

  function walk(root, lang) {
    if (!root) return;
    if (root.nodeType === 3) { translateTextNode(root, lang); return; }
    if (root.nodeType !== 1 || skip(root)) return;
    translateAttrs(root, lang);
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null);
    var n;
    while ((n = tw.nextNode())) {
      if (n.nodeType === 3) translateTextNode(n, lang); else translateAttrs(n, lang);
    }
  }

  var LTR_CSS = 'html[dir="ltr"] .bsd-forms-menu{right:auto!important;left:0!important}' +
    'html[dir="ltr"] body{direction:ltr}' +
    'html[dir="ltr"] .bsd-i18n-menu{right:auto;left:0}';
  function ensureCss() {
    if (document.getElementById('bsd-i18n-css')) return;
    var s = document.createElement('style'); s.id = 'bsd-i18n-css';
    s.textContent = LTR_CSS +
      '.bsd-i18n-wrap{position:relative;display:inline-block;align-self:center}' +
      '.bsd-i18n-btn{background:transparent;border:1px solid rgba(201,162,75,.55);color:#e8cf8a;border-radius:8px;padding:6px 10px;font-size:.8rem;cursor:pointer;font-family:inherit;white-space:nowrap}' +
      '.bsd-i18n-menu{display:none;position:absolute;top:100%;right:0;margin-top:4px;background:#152645;border:1px solid rgba(255,255,255,.15);border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,.45);min-width:200px;z-index:80;overflow:hidden}' +
      '.bsd-i18n-menu.open{display:block}' +
      '.bsd-i18n-menu .hd{color:#c9a24b;font-size:.72rem;padding:8px 14px 4px;font-weight:700}' +
      '.bsd-i18n-menu button{display:block;width:100%;text-align:start;background:none;border:none;color:#fff;padding:9px 14px;font-size:.85rem;cursor:pointer;font-family:inherit}' +
      '.bsd-i18n-menu button:hover{background:rgba(255,255,255,.08)}' +
      '.bsd-i18n-menu button.on{color:#ffdd33;font-weight:700}' +
      '.bsd-i18n-menu .sep{border-top:1px solid rgba(255,255,255,.1);margin-top:4px}' +
      '.bsd-i18n-float{position:fixed;bottom:14px;inset-inline-start:14px;z-index:9000}' +
      '@media (max-width:640px){.bsd-i18n-btn{padding:5px 8px;font-size:.75rem}.bsd-i18n-menu{min-width:180px}}';
    document.head.appendChild(s);
  }

  function langInfo(code) {
    for (var i = 0; i < state.languages.length; i++) if (state.languages[i].code === code) return state.languages[i];
    return { code: 'he', dir: 'rtl', name_native: 'עברית', name_he: 'עברית' };
  }

  function applyLanguage(code) {
    var info = langInfo(code);
    state.lang = info.code; state.dir = info.dir;
    var html = document.documentElement;
    if (info.code === 'he' && !html.hasAttribute('data-i18n-touched')) { updateButton(); return; }
    html.setAttribute('data-i18n-touched', '1');
    applying = true;
    try {
      html.setAttribute('lang', info.code);
      html.setAttribute('dir', info.dir);
      if (!html.hasAttribute('data-i18n-o-title')) html.setAttribute('data-i18n-o-title', document.title);
      var ot = html.getAttribute('data-i18n-o-title');
      document.title = info.code === 'he' ? ot : (lookup(ot, info.code) || ot);
      walk(document.body, info.code);
    } finally { applying = false; }
    startObserver();
    updateButton();
    try { document.dispatchEvent(new CustomEvent('bsd:language-changed', { detail: { lang: state.lang, dir: state.dir } })); } catch (e) {}
  }

  function startObserver() {
    if (observer || !window.MutationObserver) return;
    observer = new MutationObserver(function (muts) {
      if (applying || !document.documentElement.hasAttribute('data-i18n-touched')) return;
      applying = true;
      try {
        for (var i = 0; i < muts.length; i++) {
          var m = muts[i];
          if (m.type === 'characterData') translateTextNode(m.target, state.lang);
          else if (m.type === 'attributes') translateAttrs(m.target, state.lang);
          else for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j], state.lang);
        }
      } finally { applying = false; }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  // ---------- money ----------
  function symbolOf(code) {
    for (var i = 0; i < state.currencies.length; i++) if (state.currencies[i].code === code) return state.currencies[i].symbol;
    return code;
  }
  function locale() { return state.lang === 'he' ? 'he-IL' : (state.lang === 'el' ? 'el-GR' : 'en-GB'); }
  // amount always shown in its ORIGINAL currency; conversion is a separate, labelled value
  function formatMoney(amount, currency) {
    if (amount == null || amount === '' || isNaN(Number(amount))) return '';
    try { return new Intl.NumberFormat(locale(), { style: 'currency', currency: currency || 'ILS', maximumFractionDigits: 0 }).format(Number(amount)); }
    catch (e) { return symbolOf(currency) + Number(amount).toLocaleString(); }
  }

  // ---------- switcher ----------
  var btn = null, menu = null;
  function updateButton() {
    if (!btn) return;
    var info = langInfo(state.lang);
    btn.textContent = '🌐 ' + info.code.toUpperCase() + ' · ' + symbolOf(state.currency);
    btn.setAttribute('title', info.name_native + ' (' + info.name_he + ')');
    if (menu) {
      var bs = menu.querySelectorAll('button[data-lang],button[data-cur]');
      for (var i = 0; i < bs.length; i++) {
        var on = bs[i].getAttribute('data-lang') === state.lang || bs[i].getAttribute('data-cur') === state.currency;
        bs[i].classList.toggle('on', on);
      }
    }
  }
  function choose(kind, code) {
    if (kind === 'lang') { lsSet(LS_LANG, code); applyLanguage(code); }
    else { state.currency = code; lsSet(LS_CUR, code); updateButton();
      try { document.dispatchEvent(new CustomEvent('bsd:currency-changed', { detail: { currency: code } })); } catch (e) {} }
    var args = kind === 'lang' ? { p_language: code } : { p_currency: code };
    window.supabaseClient.rpc('set_my_locale', args).then(function (r) { if (r.error) console.warn('[i18n] save failed', r.error.message); });
    if (menu) menu.classList.remove('open');
  }
  function buildSwitcher() {
    if (btn || !document.body) return;
    ensureCss();
    var wrap = document.createElement('div'); wrap.className = 'bsd-i18n-wrap'; wrap.setAttribute('data-no-i18n', '');
    btn = document.createElement('button'); btn.type = 'button'; btn.className = 'bsd-i18n-btn';
    menu = document.createElement('div'); menu.className = 'bsd-i18n-menu';
    var h = '<div class="hd">שפה · Language · Γλώσσα</div>';
    state.languages.forEach(function (l) {
      h += '<button type="button" data-lang="' + l.code + '">' + l.name_native + ' (' + l.name_he + ')</button>';
    });
    h += '<div class="sep"></div><div class="hd">מטבע · Currency · Νόμισμα</div>';
    state.currencies.forEach(function (c) {
      h += '<button type="button" data-cur="' + c.code + '">' + c.symbol + ' ' + c.code + '</button>';
    });
    menu.innerHTML = h;
    menu.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-lang')) choose('lang', b.getAttribute('data-lang'));
      else if (b.hasAttribute('data-cur')) choose('cur', b.getAttribute('data-cur'));
    });
    btn.addEventListener('click', function (e) { e.stopPropagation(); menu.classList.toggle('open'); });
    document.addEventListener('click', function (e) { if (menu && !wrap.contains(e.target)) menu.classList.remove('open'); });
    wrap.appendChild(btn); wrap.appendChild(menu);
    var logout = document.querySelector('button[onclick="bsdLogout()"]');
    if (logout && logout.parentNode) logout.parentNode.insertBefore(wrap, logout);
    else { wrap.classList.add('bsd-i18n-float'); document.body.appendChild(wrap); }
    updateButton();
  }

  // 11.12.2026 (ברוך): all user handling sits together under ⚙️ הגדרות:
  // 💾 גיבוי נתונים → 👥 משתמשים → 🌍 ניהול שפות ומדינות. Same visibility as before (staff only).
  function moveUsersLink() {
    if (state.role !== 'admin' && state.role !== 'manager') return;
    var backup = document.querySelector('.bsd-forms-menu a[href="backup.html"]');
    if (!backup) return; // page without a settings menu: leave everything where it is
    var settings = backup.parentNode;
    if (settings.querySelector('a[href="users.html"]')) return;
    var users = document.querySelector('.bsd-forms-menu a[href="users.html"]');
    if (!users) return;
    users.style.borderTop = '1px solid rgba(255,255,255,.08)';
    settings.insertBefore(users, backup.nextSibling);
  }

  function addAdminLink() {
    if (state.role !== 'admin' || document.querySelector('a[href="i18n-admin.html"]')) return;
    // under ⚙️ הגדרות, right after 👥 משתמשים (or after גיבוי נתונים); tools menu only on a page that has no settings menu
    var backup = document.querySelector('.bsd-forms-menu a[href="backup.html"]');
    var anchor = (backup && backup.parentNode.querySelector('a[href="users.html"]')) || backup ||
                 document.querySelector('.bsd-forms-menu a[href="users.html"]');
    if (!anchor) return;
    var a = document.createElement('a');
    a.href = 'i18n-admin.html';
    a.setAttribute('style', 'display:block;color:#fff;text-decoration:none;padding:11px 16px;font-size:.85rem;border-top:1px solid rgba(255,255,255,.08);');
    a.textContent = '🌍 ניהול שפות ומדינות';
    anchor.parentNode.insertBefore(a, anchor.nextSibling);
  }

  async function init() {
    var sb = window.supabaseClient; if (!sb) return;
    var saved = lsGet(LS_LANG);
    try {
      var s = await sb.auth.getSession();
      var uid = s && s.data && s.data.session && s.data.session.user && s.data.session.user.id;
      if (!uid) {
        // signed out (e.g. login screen): keep the last language this device used
        if (saved && saved !== 'he') {
          var lr = await sb.from('i18n_languages').select('code,dir,name_native,name_he,is_active').eq('code', saved).maybeSingle();
          if (lr.data && lr.data.is_active) { state.languages = [lr.data]; applyLanguage(saved); }
        }
        return;
      }
      var res = await Promise.all([
        sb.from('profiles').select('ui_language,display_currency,i18n_beta,role').eq('id', uid).maybeSingle(),
        sb.from('i18n_languages').select('code,dir,name_native,name_he').eq('is_active', true).order('sort_order'),
        sb.from('currencies').select('code,symbol,name_he').eq('is_active', true).order('sort_order')
      ]);
      var p = res[0].data;
      if (!p) return; // columns not available -> do nothing at all
      state.role = p.role; state.beta = !!p.i18n_beta;
      state.languages = res[1].data || []; state.currencies = res[2].data || [];
      state.currency = p.display_currency || 'ILS';
      lsSet(LS_CUR, state.currency);
      try { moveUsersLink(); } catch (e) {}
      addAdminLink();
      // the language/currency the admin set for the user takes effect directly.
      // Hebrew + shekel users (everyone except those changed) see no change at all, unless marked as test users.
      var personalised = (p.ui_language && p.ui_language !== 'he') || (p.display_currency && p.display_currency !== 'ILS');
      if (!state.beta && !personalised) { lsSet(LS_LANG, 'he'); return; }
      lsSet(LS_LANG, p.ui_language || 'he');
      buildSwitcher();
      applyLanguage(p.ui_language || 'he');
      state.ready = true;
    } catch (e) { console.warn('[i18n] init skipped', e); }
  }

  window.BSDI18N = {
    t: t,
    formatMoney: formatMoney,
    get lang() { return state.lang; },
    get dir() { return state.dir; },
    get currency() { return state.currency; },
    setLanguage: function (c) { choose('lang', c); },
    setCurrency: function (c) { choose('cur', c); },
    refresh: function () { if (state.lang !== 'he') applyLanguage(state.lang); }
  };

  var started = false;
  function runOnce() { if (started) return; started = true; init(); }
  function start() {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', runOnce);
    else runOnce();
  }
  if (window.BSD_I18N_DICT) start();
  else {
    var ds = document.createElement('script');
    ds.src = (window.BSD_I18N_BASE || 'js/') + 'i18n-dict.js?v=202612111315';
    ds.onload = start; ds.onerror = start;
    (document.head || document.documentElement).appendChild(ds);
  }
})();
