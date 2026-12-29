/* BSD Connect360 — deep link survives login (29.12.2026, YOSSI-CERT-ELDAD-DIRECTCARD-20261229-01)
   leads.html?open=<uuid> / businesses.html?open=<uuid> opened while logged out used to land on the
   dashboard after login. requireAuth() now sends the requested card link to login.html as ?return=,
   and login.html goes back to it after a successful login.
   Security: only a same-origin, relative link to an allowlisted page with a UUID in ?open= is accepted.
   Anything else (other sites, //host, javascript:, other pages, extra params) falls back to the dashboard.
   Opening the card itself stays subject to the page's own permissions / RLS, exactly as before. */
(function (root) {
  'use strict';
  var PAGES = ['leads.html', 'businesses.html'];
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var TAB = /^[A-Za-z0-9_-]{1,40}$/;
  var KEY = 'bsd_login_return';
  var MAX_AGE_MS = 30 * 60 * 1000;

  function safe(raw) {
    if (typeof raw !== 'string' || !raw || raw.length > 300) return null;
    // relative only: no scheme, no protocol-relative, no backslashes, no path traversal
    if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(raw) || raw.indexOf('//') !== -1 || raw.indexOf(String.fromCharCode(92)) !== -1 || raw.indexOf('..') !== -1) return null;
    var m = /^([A-Za-z0-9_-]+\.html)\?([^#]*)$/.exec(raw);
    if (!m || PAGES.indexOf(m[1]) === -1) return null;
    var params;
    try { params = new URLSearchParams(m[2]); } catch (e) { return null; }
    var open = params.get('open');
    if (!open || !UUID.test(open)) return null;
    var out = new URLSearchParams();
    out.set('open', open.toLowerCase());
    var keys = [];
    params.forEach(function (_, k) { if (keys.indexOf(k) === -1) keys.push(k); });
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k === 'open') { if (params.getAll(k).length !== 1) return null; continue; }
      if (k === 'tab' && m[1] === 'businesses.html' && params.getAll(k).length === 1 && TAB.test(params.get(k))) { out.set('tab', params.get(k)); continue; }
      return null; // unknown parameter -> reject
    }
    return m[1] + '?' + out.toString();
  }

  function currentCardLink() {
    try {
      var page = (root.location.pathname || '').split('/').pop();
      return safe(page + (root.location.search || ''));
    } catch (e) { return null; }
  }

  // login.html URL to use when a protected page has no session.
  function loginUrl() {
    var link = currentCardLink();
    if (!link) return 'login.html';
    try { root.sessionStorage.setItem(KEY, JSON.stringify({ link: link, at: Date.now() })); } catch (e) {}
    return 'login.html?return=' + encodeURIComponent(link);
  }

  // Where login.html should go after login. Existing ?next= shortcuts keep priority.
  function afterLoginTarget(search) {
    var q;
    try { q = new URLSearchParams(search != null ? search : root.location.search); } catch (e) { q = new URLSearchParams(); }
    var next = q.get('next');
    if (next === 'matrix') return 'real-estate.html';
    if (next === 'digital-card-hub') return 'digital-cards.html?from=hub';
    if (next === 'followup-center') return 'followup-center.html';
    var target = null;
    if (q.has('return')) {
      target = safe(q.get('return'));
    } else {
      // fingerprint "sign in with password instead" reloads login.html and drops the query
      try {
        var saved = JSON.parse(root.sessionStorage.getItem(KEY) || 'null');
        if (saved && Date.now() - saved.at < MAX_AGE_MS) target = safe(saved.link);
      } catch (e) {}
    }
    try { root.sessionStorage.removeItem(KEY); } catch (e) {}
    return target || 'app.html';
  }

  root.BSDReturnTo = { safe: safe, loginUrl: loginUrl, afterLoginTarget: afterLoginTarget, PAGES: PAGES.slice() };
})(window);
