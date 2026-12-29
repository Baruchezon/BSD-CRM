/* BSD Connect360 dashboard — «קליטות אחרונות» (29.12.2026, YOSSI-CERT-ELDAD-DIRECTCARD-20261229-02)
   Newly created AND recently updated leads and businesses, merged, newest activity first, each row
   labeled «נקלט» (created) or «עודכן» (updated). Read-only: SELECT queries only; the panel never writes,
   never sends and never opens the agreement screen. Each row links to the existing direct card link
   (leads.html?open=<id> / businesses.html?open=<id>).
   Fields used (existing columns only):
     time   — created_at for «נקלט», updated_at for «עודכן» (both maintained by trg_*_touch).
     source — «נקלט»: origin_entered_by_name, else source. «עודכן»: no reliable name column for the
              updater (updated_by is a uuid), so the source is shown as «לא ידוע». Nothing is guessed.
   A record counts as updated only when updated_at is more than 60 seconds after created_at
   (on insert the trigger sets updated_at = now(), a moment after created_at).
   Permissions: queries run with the signed-in user's session, so RLS returns only rows that user may see.
   Licensed agents (agent_authorized) see a business only by its anonymous name. */
(function (root) {
  'use strict';
  var LIMIT = 15;
  var FETCH = 30;
  var UPDATE_GAP_MS = 60 * 1000;
  var SIGNED = 'יש הסכם חתום';
  var SENT = 'נשלח הסכם לחתימה';
  var UNKNOWN = 'לא ידוע';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function isUuid(v) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || '')); }
  function ts(v) { var t = v ? Date.parse(v) : NaN; return isNaN(t) ? null : t; }
  function clean(v) { return typeof v === 'string' ? v.trim() : ''; }

  function leadTypeLabel(l) {
    if (l.crm_stage === 'lead' || (!l.crm_stage && (l.website_intake_stage === 'new' || l.website_intake_stage === 'contacted'))) {
      if (l.type === 'seller') return 'ליד מוכר';
      if (l.type === 'partner') return 'ליד שותף';
      if (l.type === 'buyer') return 'ליד קונה';
      return 'ליד';
    }
    if (l.type === 'seller') return 'מוכר';
    if (l.type === 'partner') return 'שותף';
    if (l.type === 'buyer') return 'קונה';
    return 'ליד';
  }

  function agreementLabel(status) {
    if (status === SIGNED) return { text: 'הסכם חתום', cls: 'signed' };
    if (status === SENT) return { text: 'נשלח הסכם', cls: 'sent' };
    return { text: 'אין הסכם', cls: 'none' };
  }

  function fmtTime(iso) {
    if (ts(iso) == null) return '';
    try {
      return new Date(iso).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  function leadName(l) {
    return clean(l.full_name) || [l.first_name, l.last_name].map(clean).filter(Boolean).join(' ') || clean(l.business_name) || 'ללא שם';
  }

  // created vs updated, from created_at / updated_at only.
  function activityOf(r) {
    var c = ts(r.created_at), u = ts(r.updated_at);
    if (c != null && u != null && u - c > UPDATE_GAP_MS) return { event: 'updated', at: r.updated_at, t: u };
    if (c != null) return { event: 'created', at: r.created_at, t: c };
    if (u != null) return { event: 'updated', at: r.updated_at, t: u };
    return { event: 'created', at: null, t: 0 };
  }

  function sourceOf(r, event) {
    if (event === 'updated') return UNKNOWN;
    return clean(r.origin_entered_by_name) || clean(r.source) || '';
  }

  // Pure: merge created + updated lists of both tables, one row per record, newest activity first.
  function mergeRows(leads, businesses, profile, limit) {
    var agent = !!profile && profile.role === 'agent_authorized';
    var seen = {}, rows = [];
    function add(kind, r) {
      if (!r || !isUuid(r.id) || r.is_archived) return;
      var key = kind + ':' + r.id;
      if (seen[key]) return;
      seen[key] = true;
      var act = activityOf(r);
      var row = {
        kind: kind, id: r.id, event: act.event, eventLabel: act.event === 'updated' ? 'עודכן' : 'נקלט',
        at: act.at, t: act.t, source: sourceOf(r, act.event),
        agreement: agreementLabel(r.agreement_status)
      };
      if (kind === 'lead') {
        row.name = leadName(r); row.type = leadTypeLabel(r); row.number = '';
        row.href = 'leads.html?open=' + encodeURIComponent(r.id);
      } else {
        row.name = agent
          ? (clean(r.anon_display_name) || clean(r.anonymous_name) || 'עסק')
          : (clean(r.internal_name) || clean(r.owner_name) || 'עסק');
        row.type = 'עסק'; row.number = r.business_number || '';
        row.href = 'businesses.html?open=' + encodeURIComponent(r.id);
      }
      rows.push(row);
    }
    (leads || []).forEach(function (l) { add('lead', l); });
    (businesses || []).forEach(function (b) { add('business', b); });
    rows.sort(function (a, b) { return b.t - a.t; });
    return rows.slice(0, limit || LIMIT);
  }

  function rowHtml(r) {
    var meta = [r.type, r.number, fmtTime(r.at) || UNKNOWN, r.source ? 'מקור: ' + r.source : ''].filter(Boolean).map(esc).join(' · ');
    return '<a class="ri-row" href="' + esc(r.href) + '" data-ri-event="' + esc(r.event) + '">' +
      '<span class="ri-ev ri-ev-' + esc(r.event) + '">' + esc(r.eventLabel) + '</span>' +
      '<span class="ri-main"><b class="ri-name">' + esc(r.name) + '</b><small class="ri-meta">' + meta + '</small></span>' +
      '<span class="ri-agr ri-agr-' + r.agreement.cls + '">' + esc(r.agreement.text) + '</span>' +
      '</a>';
  }

  var CSS = '' +
    '#recentIntakes{background:#fff;border:1px solid #e6e1d3;border-radius:12px;margin:14px 0 18px;box-shadow:0 2px 8px rgba(14,27,52,.05);direction:rtl;text-align:right}' +
    '#recentIntakes>summary{cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;font-weight:800;color:#0e1b34;font-size:.95rem}' +
    '#recentIntakes>summary::-webkit-details-marker{display:none}' +
    '#recentIntakes>summary .ri-count{font-weight:600;color:#6c7488;font-size:.8rem}' +
    '#recentIntakes .ri-list{border-top:1px solid #f0ede4;max-height:420px;overflow:auto}' +
    '#recentIntakes .ri-row{display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid #f5f2ea;text-decoration:none;color:inherit}' +
    '#recentIntakes .ri-row:hover,#recentIntakes .ri-row:focus{background:#faf8f1}' +
    '#recentIntakes .ri-ev{flex:none;font-size:.72rem;font-weight:800;border-radius:6px;padding:2px 8px}' +
    '#recentIntakes .ri-ev-created{background:#e8eefb;color:#1d3f8f}' +
    '#recentIntakes .ri-ev-updated{background:#f3ecfb;color:#5b2d91}' +
    '#recentIntakes .ri-main{display:flex;flex-direction:column;min-width:0;flex:1}' +
    '#recentIntakes .ri-name{color:#0e1b34;font-size:.9rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '#recentIntakes .ri-meta{color:#6c7488;font-size:.76rem;margin-top:2px}' +
    '#recentIntakes .ri-agr{flex:none;font-size:.74rem;font-weight:700;border-radius:999px;padding:3px 10px;border:1px solid transparent}' +
    '#recentIntakes .ri-agr-signed{background:#e6f6ec;color:#1d7a3a;border-color:#bfe6cc}' +
    '#recentIntakes .ri-agr-sent{background:#fff6d6;color:#7a5b00;border-color:#f1dc8a}' +
    '#recentIntakes .ri-agr-none{background:#fdecec;color:#a32020;border-color:#f3c2c2}' +
    '#recentIntakes .ri-empty{padding:14px 16px;color:#6c7488;font-size:.85rem}' +
    '@media (max-width:600px){#recentIntakes .ri-row{padding:10px 12px;gap:8px}#recentIntakes .ri-name{white-space:normal}}';

  function ensureStyle() {
    if (document.getElementById('recentIntakesCss')) return;
    var st = document.createElement('style');
    st.id = 'recentIntakesCss';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function mount(anchor) {
    var host = document.getElementById('recentIntakesHost');
    if (host) return host;
    host = document.createElement('div');
    host.id = 'recentIntakesHost';
    var a = anchor || document.getElementById('globalSearch');
    if (a && a.parentNode) a.parentNode.insertBefore(host, a.nextSibling);
    else document.body.appendChild(host);
    return host;
  }

  // SELECT only (supabase-js .select()). Four reads: newest created + newest updated, per table.
  async function fetchRows(client) {
    var leadCols = 'id,type,full_name,first_name,last_name,business_name,source,origin_entered_by_name,agreement_status,created_at,updated_at,is_archived,crm_stage,website_intake_stage';
    var bizCols = 'id,internal_name,owner_name,anon_display_name,anonymous_name,business_number,source,origin_entered_by_name,agreement_status,created_at,updated_at,is_archived';
    function q(table, cols, orderCol) {
      return client.from(table).select(cols).eq('is_archived', false).order(orderCol, { ascending: false, nullsFirst: false }).limit(FETCH);
    }
    var res = await Promise.all([
      q('leads', leadCols, 'created_at'), q('leads', leadCols, 'updated_at'),
      q('businesses', bizCols, 'created_at'), q('businesses', bizCols, 'updated_at')
    ]);
    function ok(r) { return r && !r.error ? (r.data || []) : []; }
    return {
      leads: ok(res[0]).concat(ok(res[1])),
      businesses: ok(res[2]).concat(ok(res[3])),
      errors: res.map(function (r) { return r && r.error; }).filter(Boolean),
      reads: res.length
    };
  }

  function render(host, rows, errors) {
    var body;
    if (rows.length) body = rows.map(rowHtml).join('');
    else body = '<div class="ri-empty">' + (errors && errors.length >= 4 ? 'לא ניתן לטעון את הקליטות כרגע' : 'אין קליטות להצגה') + '</div>';
    host.innerHTML = '<details id="recentIntakes" open><summary><span>📥 קליטות אחרונות</span><span class="ri-count">' +
      (rows.length ? rows.length + ' אחרונות' : '') + '</span></summary><div class="ri-list">' + body + '</div></details>';
  }

  async function init(profile, client) {
    if (!profile || profile.status === 'blocked') return null;
    ensureStyle();
    var host = mount();
    host.innerHTML = '<details id="recentIntakes" open><summary><span>📥 קליטות אחרונות</span></summary><div class="ri-list"><div class="ri-empty">טוען...</div></div></details>';
    try {
      var got = await fetchRows(client || root.supabaseClient);
      var rows = mergeRows(got.leads, got.businesses, profile, LIMIT);
      render(host, rows, got.errors);
      return rows;
    } catch (e) {
      render(host, [], [e, e, e, e]);
      return [];
    }
  }

  root.BSDRecentIntakes = { init: init, mergeRows: mergeRows, rowHtml: rowHtml, activityOf: activityOf, LIMIT: LIMIT };
})(window);
