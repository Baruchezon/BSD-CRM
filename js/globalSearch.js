// Shared search for the dashboard, leads and buyers.
// Every result has a ⋮ menu: open card, send agreement, send business card, WhatsApp, call.
// Data: paginated bsd_unified_search_v2 (SECURITY INVOKER; caller's own RLS). One character, debounced.
(function () {
  'use strict';
  const MIN = 1;
  const DEBOUNCE_MS = 180;
  const PAGE_LIMIT = 40;   // תוצאות ראשונות
  const REQUEST_TIMEOUT_MS = 15000;
  const BADGE_STYLE = {
    'קונה': ['#e0ecff', '#1d4ed8'],
    'בעל עסק': ['#ffe9d6', '#c2410c'],
    'משקיע': ['#efe5ff', '#6d28d9'],
    'עסק': ['#d9f5ee', '#0f766e'],
    'מתווך': ['#dff3fd', '#0369a1'],
    'נרשם לעדכונים': ['#fde4f1', '#be185d'],
    'לקוח VIP': ['#fde4f1', '#be185d'],
    'משימה / תזכורת': ['#e1f3ff', '#075985'],
    'התאמה': ['#ede9fe', '#6d28d9'],
    'מתעניין בהכשרה': ['#fff1cc', '#a16207'],
  };
  const KIND_ICON = { task:'🗓️', match:'🔗', estate_asset:'🏠', estate_investor:'👤', estate_report:'📄', estate_evidence:'📋', lead: '👤', review: '📋', business: '🏢', broker: '🤝', subscriber: '📬', training: '🎓' };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function safeHref(h) {
    if (/^real-estate\.html\?record=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(h || ''))) return h;
    if (/^(?:leads|businesses|brokers|site-buyers|training-admin|leads-hub)\.html\?open=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(h || ''))) return h;
    if (/^tasks\.html\?open=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(h || ''))) return h;
    if (/^match-detail\.html\?id=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(h || ''))) return h;
    return /^leads-hub\.html\?open=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}&tab=y2026$/i.test(String(h || '')) ? h : '#';
  }

  function cardHref(h) {
    h = safeHref(h);
    return h.startsWith('leads.html?open=') || h.startsWith('businesses.html?open=') ? h + '&from=search' : h;
  }

  function injectStyle() {
    if (document.getElementById('gsStyle')) return;
    const css = `
.gs-wrap{position:relative;margin:4px 0 26px;z-index:30}
.gs-shell{position:relative;border-radius:22px;padding:3px;background:linear-gradient(120deg,#f5c84c,#ff8a5b 25%,#e04f9a 48%,#7c5cff 72%,#22b8cf);
  box-shadow:0 14px 28px rgba(14,27,52,.18),0 4px 0 #b88a1c,0 6px 14px rgba(124,92,255,.22);transition:transform .15s ease,box-shadow .15s ease}
.gs-shell:focus-within{transform:translateY(-2px);box-shadow:0 20px 38px rgba(14,27,52,.24),0 5px 0 #b88a1c,0 10px 24px rgba(124,92,255,.32)}
.gs-inner{display:flex;align-items:center;gap:12px;border-radius:19px;padding:6px 18px;
  background:linear-gradient(180deg,#ffffff 0%,#fbf7ec 100%);box-shadow:inset 0 2px 0 #fff,inset 0 -3px 8px rgba(14,27,52,.08)}
.gs-icon{flex:none;width:42px;height:42px;border-radius:14px;display:grid;place-items:center;font-size:1.25rem;
  background:linear-gradient(145deg,#1b2f57,#0e1b34);color:#f5c84c;box-shadow:0 3px 0 #050b18,inset 0 1px 0 rgba(255,255,255,.18)}
.gs-input{flex:1;min-width:0;border:0;outline:0;background:transparent;font-family:inherit;font-size:1.15rem;color:#0e1b34;padding:14px 2px;direction:rtl}
.gs-input::placeholder{color:#8a8fa3}
.gs-clear{flex:none;border:0;background:#eef0f6;color:#4b5470;border-radius:10px;width:32px;height:32px;cursor:pointer;font-size:1rem;display:none}
.gs-wrap.has-q .gs-clear{display:block}
.gs-hint{margin:8px 6px 0;font-size:.78rem;color:#7a8095}
.gs-panel{position:absolute;inset-inline:0;top:calc(100% + 10px);background:#fff;border-radius:18px;border:1px solid #ece6d2;
  box-shadow:0 24px 50px rgba(14,27,52,.22);max-height:min(62vh,560px);overflow:auto;padding:8px;display:none}
.gs-wrap.open .gs-panel{display:block}
.gs-row{display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:13px;text-decoration:none;color:#0e1b34;border:1px solid transparent}
.gs-row:hover,.gs-row.on{background:linear-gradient(90deg,#fff8e4,#f4f1ff);border-color:#efe2b5}
.gs-kind{flex:none;width:38px;height:38px;border-radius:12px;display:grid;place-items:center;font-size:1.1rem;background:#f4f5fa;box-shadow:inset 0 -2px 0 rgba(0,0,0,.06)}
.gs-main{flex:1;min-width:0}
.gs-title{font-weight:700;font-size:.98rem;overflow-wrap:anywhere}.gs-location{font-size:.82em;color:#1d4ed8;font-weight:700}
.gs-sub{font-size:.8rem;color:#646b80;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gs-badges{flex:none;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;max-width:46%}
.gs-badge{font-size:.72rem;font-weight:700;padding:3px 10px;border-radius:999px;white-space:nowrap;box-shadow:inset 0 -1px 0 rgba(0,0,0,.08)}
.gs-badge.arch{background:#e9eaee;color:#4b5060}
.gs-badge.extra{background:#fff4d6;color:#8a6410}
.gs-empty{padding:18px;text-align:center;color:#6b7186;font-size:.9rem}
.gs-count{padding:4px 10px 8px;font-size:.75rem;color:#8a8fa3}
.gs-row{padding:0;gap:0;flex-wrap:wrap}
.gs-row .gs-links{flex-basis:100%;min-width:0;box-sizing:border-box;padding:0 62px 10px 12px;margin-top:-4px}
@media (max-width:640px){.gs-row .gs-links{padding:0 12px 10px 12px}}
.gs-link{flex:1;min-width:0;display:flex;align-items:center;gap:12px;padding:11px 12px;text-decoration:none;color:inherit}
.gs-more{flex:none;width:40px;height:40px;margin-inline-start:2px;margin-inline-end:6px;border-radius:12px;border:1px solid #e3dcc4;background:#fff;color:#1b2f57;font-size:1.35rem;font-weight:800;line-height:1;cursor:pointer;box-shadow:0 2px 0 #e9e2cc}
.gs-more:hover,.gs-more[aria-expanded="true"]{background:#1b2f57;color:#f5c84c;border-color:#1b2f57}
.gs-menu{position:fixed;z-index:9999;min-width:230px;max-width:min(320px,calc(100vw - 16px));max-height:min(70vh,460px);overflow:auto;background:#152645;border:1px solid rgba(255,255,255,.15);border-radius:12px;box-shadow:0 18px 40px rgba(0,0,0,.45);direction:rtl;padding:4px 0}
.gs-menu-head{padding:10px 16px 8px;color:#f5c84c;font-weight:800;font-size:.88rem;border-bottom:1px solid rgba(255,255,255,.1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gs-menu button,.gs-menu a{display:block;width:100%;text-align:right;background:none;border:0;color:#fff;text-decoration:none;padding:12px 16px;font-size:.9rem;font-family:inherit;cursor:pointer;border-top:1px solid rgba(255,255,255,.08)}
.gs-menu .gs-menu-head + button,.gs-menu .gs-menu-head + a{border-top:0}
.gs-menu button:hover,.gs-menu a:hover,.gs-menu button:focus-visible,.gs-menu a:focus-visible{background:rgba(245,200,76,.14);outline:0}
.gs-menu .gs-menu-note{padding:10px 16px;color:#b9c3d8;font-size:.8rem;border-top:1px solid rgba(255,255,255,.08)}
.gs-menu .gs-menu-ok{color:#86efac}
.gs-links{display:flex;flex-wrap:wrap;gap:6px;margin-top:5px}
.gs-presence{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0 0;font-size:.76rem}
.gs-presence span{padding:3px 7px;border-radius:7px;background:#f1f3f6;color:#4b5563;font-weight:700}
.gs-presence .yes{background:#dcfce7;color:#166534}
.gs-open-label{display:inline-block;color:#1d4ed8;font-size:.82rem;margin-top:6px;font-weight:800}
.gs-row .gs-sub{white-space:normal;overflow-wrap:anywhere}
.gs-meeting{border:1px solid #d4d9e6;background:#f8fafc;color:#17346c;border-radius:10px;padding:7px 10px;margin:4px 0 6px;font-weight:700;cursor:pointer;font-family:inherit}
#estate .gs-wrap{margin:0;z-index:70}#estate .gs-inner{padding:2px 10px;text-align:right}#estate .gs-shell{border-radius:14px;box-shadow:none}#estate .gs-inner{border-radius:11px}#estate .gs-icon{width:30px;height:30px;border-radius:9px}#estate .gs-input{padding:8px 2px;font-size:.92rem;color:#0e1b34}#estate .gs-hint{display:none}#estate .gs-panel{min-width:min(480px,calc(100vw - 24px));inset-inline-start:auto;inset-inline-end:0;direction:rtl}#estate .gs-link{color:#0e1b34}
@media(max-width:760px){#estate .gs-panel{position:fixed;inset-inline:12px;top:var(--gs-top,112px);max-height:65vh;min-width:0}.gs-link{gap:8px;padding:9px}.gs-badges{max-width:30%}}
.gs-linked{font-size:.74rem;font-weight:700;color:#7c2d12;background:#fff1e6;border:1px solid #f6d3b8;border-radius:12px;padding:3px 10px;text-decoration:none;white-space:normal;overflow-wrap:anywhere;max-width:100%;box-sizing:border-box;line-height:1.45}
.gs-linked:hover{background:#ffe2cc}
.gs-badge.fz{background:#fde68a;color:#78350f}
.gs-sep{padding:10px 12px 4px;font-size:.78rem;font-weight:800;color:#92400e}
.gs-moreall{display:block;width:calc(100% - 8px);margin:8px 4px 4px;padding:11px;border-radius:12px;border:1px dashed #c9b27a;background:#fffaf0;color:#1b2f57;font-weight:800;font-family:inherit;font-size:.9rem;cursor:pointer}
.gs-moreall:hover{background:#fff1cc}
.bsd-hl{background:#fde68a;color:inherit;border-radius:3px;padding:0 1px}
.gs-where{display:inline-block;font-size:.72rem;font-weight:700;color:#0f766e;background:#e6f6f1;border-radius:8px;padding:1px 8px;margin-inline-end:6px;vertical-align:1px}
.gs-excerpt{font-size:.86rem;color:#334155;margin-top:5px;line-height:1.45;overflow-wrap:anywhere;white-space:normal}.gs-nomatch{padding:12px 12px 4px;font-weight:800;color:#92400e;font-size:.92rem}
.gs-else{margin:10px auto 0;max-width:720px;text-align:right;direction:rtl;background:#fffaf0;border:1px dashed #d9c48a;border-radius:12px;padding:10px 12px;color:#4b5470;font-size:.88rem}
.gs-else-h{font-weight:800;color:#1b2f57;margin-bottom:6px}
.gs-else a{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;padding:7px 4px;border-top:1px solid #efe6cc;color:#1b2f57;text-decoration:none}
.gs-else a:hover{background:#fff1cc}
.gs-else-t{font-weight:700}.gs-else-l{font-size:.78rem;color:#1d4ed8;font-weight:700}
.gs-else-more{padding-top:6px;font-size:.8rem;color:#7a8095}
.gs-toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);z-index:10000;background:#0e1b34;color:#fff;padding:12px 20px;border-radius:12px;font-size:.9rem;box-shadow:0 10px 30px rgba(0,0,0,.35);direction:rtl;max-width:calc(100vw - 32px)}
@media (max-width:640px){.gs-input{font-size:1rem;padding:12px 0}.gs-badges{max-width:40%}.gs-icon{width:36px;height:36px}}
`;
    const el = document.createElement('style');
    el.id = 'gsStyle';
    el.textContent = css;
    document.head.appendChild(el);
  }

  function badgeHtml(label) {
    const [bg, fg] = BADGE_STYLE[label] || ['#eef0f6', '#334'];
    return `<span class="gs-badge" style="background:${bg};color:${fg}">${esc(label)}</span>`;
  }

  function recordLocation(r, detail) {
    if (r.kind === 'review') return 'לידים 2026';
    if (r.is_archived || (detail && detail.is_archived)) return 'ארכיון ' + (r.kind === 'business' ? 'עסקים' : r.kind === 'lead' ? 'לקוחות' : '');
    if (r.kind === 'lead' || r.kind === 'business') {
      if (!detail) return 'מיקום לא אומת';
      if (detail.crm_stage === 'in_progress') return 'לקוחות בטיפול';
      if (detail.crm_stage === 'lead') return 'לידים';
      if (r.kind === 'business') return 'רשימת העסקים';
      if (String(r.href || '').startsWith('leads-hub.html?')) return 'לידים';
      return r.badge === 'בעל עסק' ? 'רשימת לקוחות' : 'רשימת הקונים';
    }
    return ({broker:'מתווכים', subscriber:'נרשמים לעדכונים', training:'מתעניינים בהכשרה'})[r.kind] || 'מיקום לא אומת';
  }

  async function addLocations(rows) {
    // 10.12.2026: השרת מחזיר מיקום מדויק (location) לפי כללי המסכים עצמם.
    if (rows.length && rows.every(r => typeof r.location === 'string' && r.location)) {
      return rows.map(r => ({...r, list_location: r.location}));
    }
    const detail = new Map();
    await Promise.all([['lead','leads'], ['business','businesses']].map(async ([kind, table]) => {
      const ids = rows.filter(r => r.kind === kind).map(r => r.id);
      if (!ids.length) return;
      try {
        const {data, error} = await window.supabaseClient.from(table).select('id,crm_stage,is_archived').in('id', ids);
        if (!error) (data || []).forEach(r => detail.set(kind + ':' + r.id, r));
      } catch (_) { /* never guess the stage on lookup failure */ }
    }));
    return rows.map(r => ({...r, list_location: recordLocation(r, detail.get(r.kind + ':' + r.id))}));
  }

  // 10.12.2026: כרטיסים נוספים של אותו אדם (אותו טלפון / קישור לכרטיס העסק) - מגיעים מהשרת.
  function linkedHtml(r) {
    const list = Array.isArray(r.linked) ? r.linked : [];
    if (!list.length) return '';
    return '<div class="gs-links">' + list.map(x => {
      const h = cardHref(x && x.href);
      const label = 'כרטיס מקושר: ' + (x.title || '') + ' (' + (x.where || '') + ')';
      return h === '#' ? `<span class="gs-linked">${esc(label)}</span>`
        : `<a class="gs-linked" data-gs-linked="1" href="${esc(h)}" title="${esc(label)}">🔗 ${esc(label)}</a>`;
    }).join('') + '</div>';
  }

  function hl(text, q) {
    return (q && window.BSDSearch && BSDSearch.highlight) ? BSDSearch.highlight(text, q) : esc(text);
  }
  function whereHtml(r) {
    return r.matched_in && !r.fuzzy ? `<span class="gs-where">נמצא ${esc(r.matched_in)}</span>` : '';
  }
  function presenceHtml(r) {
    if (!r.presence) return '';
    return '<div class="gs-presence">' + [['business','כרטיס עסק'],['buyer','ברשימת הקונים'],['lead','ברשימת הלידים']].map(([key,label]) =>
      '<span class="' + (r.presence[key] ? 'yes' : '') + '">' + label + ': ' + (r.presence[key] ? 'קיים' : 'לא נמצא') + '</span>'
    ).join('') + '</div>';
  }
  function supportsMeeting(r) { return ['lead','business','estate_asset','estate_investor'].includes(r.kind); }
  function rowHtml(r, i, q) {
    const badges = [badgeHtml(r.division === 'estate' ? 'נדל״ן' : 'Connect360'), badgeHtml(r.badge)];
    if (r.fuzzy) badges.push('<span class="gs-badge fz">אולי התכוונת</span>');
    else if (r.extra_badge) badges.push(`<span class="gs-badge extra">${esc(r.extra_badge)}</span>`);
    if (r.is_archived) badges.push('<span class="gs-badge arch">בארכיון</span>');
    return `<div class="gs-row" id="gsResult${i}" role="option" aria-selected="false">
      <a class="gs-link" href="${esc(cardHref(r.href))}">
      <span class="gs-kind" aria-hidden="true">${KIND_ICON[r.kind] || '🔎'}</span>
      <span class="gs-main"><div class="gs-title">${hl(r.title, q)} <span class="gs-location">(${esc(r.list_location || "מיקום לא אומת")})</span></div><div class="gs-sub">${whereHtml(r)}${hl(r.subtitle || '', q)}</div>${r.matched_excerpt ? `<div class="gs-excerpt">${hl(r.matched_excerpt, q)}</div>` : ''}${presenceHtml(r)}<span class="gs-open-label">פתח כרטיס מקורי</span></span>
      <span class="gs-badges">${badges.join('')}</span></a>
      <button type="button" class="gs-more" data-gs-more="${i}" aria-haspopup="menu" aria-expanded="false" aria-label="פעולות עבור ${esc(r.title)}" title="פעולות">⋮</button>${supportsMeeting(r) ? `<div class="gs-links"><button type="button" class="gs-meeting" data-gs-meeting="${i}">דף לפגישה · צפייה והדפסה</button></div>` : ''}${linkedHtml(r)}</div>`;
  }

  // ───── תפריט שלוש נקודות על כל תוצאה (26.11.2026, בקשת ברוך) ─────
  // מכל תוצאה בחיפוש: פתיחת כרטיס, שליחת הסכם, שליחת כרטיס ביקור, וואטסאפ וחיוג -
  // בלי לחפש באיזה מסך הרשומה נמצאת. שליחת ההסכם עושה בדיוק מה שעושים
  // sendAgreementForLead / sendAgreementForBiz / sendAgreementForBroker במסכים עצמם.
  const AGREEMENT_URL = 'https://baruchezon.github.io/bsd-contracts/bsd-admin-prep.html?';
  const SIGNED = 'יש הסכם חתום';
  const SENT = 'נשלח הסכם לחתימה';
  const DETAIL = {
    lead: ['leads', 'id,full_name,first_name,last_name,phone,phone2,type,business_name,requested_field,agreement_status,whatsapp_channel'],
    business: ['businesses', 'id,internal_name,owner_name,owner_phone,agreement_status,whatsapp_channel'],
    broker: ['brokers', 'id,full_name,first_name,last_name,phone,agreement_status,commission_type,full_handling_pct,referral_pct,whatsapp_channel'],
    review: ['leads_2026_review', 'id,full_name,phone'],
    training: ['training_leads', 'id,first_name,last_name,phone'],
    subscriber: ['business_alert_subscribers', 'id,first_name,last_name,phone'],
  };
  let menuEl = null, menuBtn = null, profilePromise = null, cardPromise = null;

  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'gs-toast';
    t.setAttribute('role', 'status');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4200);
  }
  function getProfile() {
    try { if (typeof CURRENT_PROFILE !== 'undefined' && CURRENT_PROFILE && CURRENT_PROFILE.id) return Promise.resolve(CURRENT_PROFILE); } catch (_) {}
    if (!profilePromise) {
      profilePromise = (async () => {
        const { data: u } = await window.supabaseClient.auth.getUser();
        const uid = u && u.user && u.user.id;
        if (!uid) return null;
        const { data } = await window.supabaseClient.from('profiles').select('*').eq('id', uid).maybeSingle();
        return data || null;
      })().catch(() => { profilePromise = null; return null; });
    }
    return profilePromise;
  }
  function canSendAgreement(p) {
    if (!p) return false;
    if (p.role === 'admin' || p.role === 'manager') return true;
    return !!p.can_send_agreement;
  }
  function myCard() {
    if (!cardPromise) {
      cardPromise = (async () => {
        const p = await getProfile();
        if (!p) return null;
        const { data, error } = await window.supabaseClient.from('agent_digital_cards').select('*')
          .eq('owner_user_id', p.id).order('created_at', { ascending: false });
        if (error) throw error;
        const rows = data || [];
        return rows.find(c => c.short_code === 'ezon') || rows.find(c => c.is_published) || rows[0] || null;
      })().catch(() => { cardPromise = null; return null; });
    }
    return cardPromise;
  }
  function cardUrl(c) {
    return c.short_code
      ? new URL(c.short_code === 'ezon' ? 'c/ezon/' : 'c/#' + encodeURIComponent(c.short_code), location.href).href
      : new URL('digital-card.html?card=' + encodeURIComponent(c.public_token), location.href).href;
  }
  function phoneFromSubtitle(sub) {
    const m = String(sub || '').match(/\+?\d[\d\s().-]{6,}\d/);
    return m ? m[0] : '';
  }
  // 050-1234567 / +972 50… → 972501234567 (לוואטסאפ). מחזיר '' כשזה לא מספר תקין.
  function waDigits(phone) {
    let d = String(phone || '').replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (/^0[1-9]\d{7,8}$/.test(d)) d = '972' + d.slice(1);
    if (/^9720/.test(d)) d = '972' + d.slice(4);
    return /^[1-9]\d{8,14}$/.test(d) ? d : '';
  }
  function personName(rec, fallback) {
    if (!rec) return fallback || '';
    return (rec.full_name && String(rec.full_name).trim())
      || [rec.first_name, rec.last_name].filter(Boolean).join(' ').trim()
      || fallback || '';
  }
  async function loadDetail(r) {
    const d = DETAIL[r.kind];
    if (!d) return null;
    try {
      const { data } = await window.supabaseClient.from(d[0]).select(d[1]).eq('id', r.id).maybeSingle();
      return data || null;
    } catch (_) { return null; }
  }
  async function sendAgreement(r, rec, preWin) {
    if (r.kind === 'broker'){
      location.href = 'brokers.html?open=' + encodeURIComponent(rec.id) + '&agreement=1';
      return;
    }
    const table = DETAIL[r.kind][0];
    // נפתח חלון מיד בלחיצה (לפני כל המתנה לשרת), כדי שחוסם החלונות הקופצים
    // בטלפון ובדפדפן לא יחסום אותו. הכתובת נקבעת אחרי עדכון הסטטוס.
    const win = preWin || window.open('', '_blank');
    try {
      const languageCheck=await window.supabaseClient.from(table).select('owner_language').eq('id',rec.id).single();
      if(languageCheck.error||languageCheck.data?.owner_language==='en'){win?.close();toast('נדרשת בדיקת שפה או גרסת הסכם באנגלית');return}
      if (rec.agreement_status !== SIGNED) {
        const patch = r.kind === 'lead' ? { agreement_status: SENT, agreement_sent: true } : { agreement_status: SENT };
        const { error } = await window.supabaseClient.from(table).update(patch).eq('id', rec.id);
        if (error) throw error;
        rec.agreement_status = SENT;
      }
      let params;
      if (r.kind === 'lead') {
        params = new URLSearchParams({
          type: rec.type === 'seller' ? 'seller' : 'buyer', recordId: rec.id, recordTable: 'leads', leadType: rec.type || '',
          name: personName(rec), phone: rec.phone || '',
          biz: rec.type === 'seller' ? (rec.business_name || '') : (rec.requested_field || ''),
        });
      } else if (r.kind === 'business') {
        params = new URLSearchParams({
          type: 'seller', recordId: rec.id, recordTable: 'businesses',
          name: rec.owner_name || '', phone: rec.owner_phone || '', biz: rec.internal_name || '',
        });
      }
      if (window.BSD_CONFIG && window.BSD_CONFIG.WHATSAPP_API_UI === true && rec.whatsapp_channel === 'api') {
        params.set('waApi', '1'); params.set('recordTable', table);
      }
      const url = AGREEMENT_URL + params.toString();
      if (win && !win.closed) win.location.href = url; else window.open(url, '_blank');
      toast('נפתח ממשק הכנת ההסכם עבור ' + (personName(rec) || rec.owner_name || r.title));
    } catch (e) {
      if (win && !win.closed) win.close();
      toast('שליחת ההסכם לא הצליחה: ' + ((e && e.message) || e));
    }
  }

  // ───── לקוח VIP (נרשם לעדכונים): העבר לרשימת הקונים + שלח הסכם התקשרות (10.12.2026, בקשת ברוך) ─────
  // אותו מנגנון «הפיכה לקונה» שקיים במסך הקונים VIP (business-alert-admin / convert_lead).
  async function vipApi(action, payload) {
    const { data: { session } } = await window.supabaseClient.auth.getSession();
    if (!session) throw new Error('אין התחברות');
    const res = await fetch(String((window.BSD_CONFIG && window.BSD_CONFIG.SUPABASE_URL) || '') + '/functions/v1/business-alert-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
      body: JSON.stringify(Object.assign({ action }, payload || {}))
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.ok === false) throw new Error(body.message || body.error || 'שגיאה');
    return body;
  }
  async function vipLeadId(subId) {
    try {
      const { data } = await window.supabaseClient.from('business_alert_subscribers').select('crm_lead_id').eq('id', subId).maybeSingle();
      return (data && data.crm_lead_id) || null;
    } catch (_) { return null; }
  }
  function toastLink(msg, href, label) {
    const t = document.createElement('div');
    t.className = 'gs-toast';
    t.setAttribute('role', 'status');
    t.textContent = msg + ' ';
    if (href) {
      const a = document.createElement('a');
      a.href = href; a.textContent = label || 'פתיחה';
      a.style.cssText = 'color:#f5c84c;font-weight:800;text-decoration:underline';
      t.appendChild(a);
    }
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 6500);
  }
  async function vipMoveToBuyers(r) {
    try {
      const result = await vipApi('convert_lead', { id: r.id });
      r.__leadId = result.lead_id || null;
      toastLink(result.already ? 'כבר יש ל' + (r.title || 'לקוח') + ' כרטיס קונה.' : 'נוצר כרטיס קונה ל' + (r.title || 'לקוח') + '. הוא נשאר גם ב-VIP וממשיך לקבל מיילים.',
        result.lead_id ? 'leads.html?open=' + encodeURIComponent(result.lead_id) : '', 'פתח כרטיס קונה');
    } catch (e) { toast('ההעברה לרשימת הקונים לא הצליחה: ' + ((e && e.message) || e)); }
  }
  async function vipSendAgreement(r) {
    const win = window.open('', '_blank'); // נפתח מיד בלחיצה - שחוסם החלונות לא יחסום
    try {
      let leadId = r.__leadId || await vipLeadId(r.id);
      if (!leadId) {
        const result = await vipApi('convert_lead', { id: r.id });
        leadId = result.lead_id;
        if (!leadId) throw new Error('לא נוצר כרטיס קונה');
      }
      r.__leadId = leadId;
      const { data: lead, error } = await window.supabaseClient.from('leads').select(DETAIL.lead[1]).eq('id', leadId).maybeSingle();
      if (error) throw error;
      if (!lead) throw new Error('כרטיס הקונה לא נמצא');
      await sendAgreement({ kind: 'lead', title: r.title }, lead, win); // אותה שליחה בדיוק כמו לקונה רגיל
    } catch (e) {
      if (win && !win.closed) win.close();
      toast('שליחת ההסכם לא הצליחה: ' + ((e && e.message) || e));
    }
  }

  async function sendCard(phone) {
    const wa = waDigits(phone);
    const win = window.open('', '_blank');
    try {
      const c = await myCard();
      if (!c) { if (win) win.close(); toast('עדיין אין לך כרטיס ביקור. אפשר ליצור אותו במסך «כרטיס ביקור דיגיטלי».'); return; }
      if (!c.is_published) { if (win) win.close(); toast('כרטיס הביקור שלך בטיוטה. יש לפרסם אותו במסך «כרטיס ביקור דיגיטלי» לפני שליחה.'); return; }
      const language=await window.supabaseClient.rpc('bsd_english_contact',{p_phone:wa});
      if(language.error||language.data!==false){win?.close();toast('כרטיס הביקור בעברית בלבד. השליחה נעצרה.');return}
      const text = 'שלום, מצורף כרטיס הביקור הדיגיטלי שלי: ' + c.full_name + '\n' + cardUrl(c);
      const url = 'https://wa.me/' + wa + '?text=' + encodeURIComponent(text);
      if (win && !win.closed) win.location.href = url; else window.open(url, '_blank');
    } catch (e) {
      if (win && !win.closed) win.close();
      toast('לא ניתן לשלוח את כרטיס הביקור: ' + ((e && e.message) || e));
    }
  }

  function closeMenu(restoreFocus) {
    if (!menuEl) return;
    menuEl.remove();
    menuEl = null;
    if (menuBtn) {
      menuBtn.setAttribute('aria-expanded', 'false');
      if (restoreFocus && menuBtn.isConnected) menuBtn.focus({ preventScroll: true });
    }
    menuBtn = null;
  }
  let sheetLoader;
  function loadMeetingSheet() {
    if (window.BSDMeetingSheet && window.BSDMeetingSheet.openFromLead) return Promise.resolve(window.BSDMeetingSheet);
    if (!sheetLoader) sheetLoader = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = 'js/meetingPrepSheet.js?v=202612230715';
      script.onload = () => window.BSDMeetingSheet ? resolve(window.BSDMeetingSheet) : reject(Error('לא ניתן לטעון את דף הפגישה'));
      script.onerror = () => { sheetLoader = null; reject(Error('לא ניתן לטעון את דף הפגישה')); };
      document.head.appendChild(script);
    });
    return sheetLoader;
  }
  async function openMeeting(r) {
    if (!supportsMeeting(r)) return;
    try {
      const profile = await getProfile();
      if (!profile || profile.status !== 'active') throw Error('נדרשת התחברות פעילה');
      const table = r.kind === 'lead' ? 'leads' : r.kind === 'business' ? 'businesses' : 'estate_records';
      const {data:rec,error} = await window.supabaseClient.from(table).select('*').eq('id',r.id).maybeSingle();
      if (error || !rec) throw Error('הכרטיס לא נמצא או שאין הרשאה לצפות בו');
      if (r.kind === 'lead' && ['buyer','partner'].includes(rec.type) && profile.role !== 'admin' && rec.created_by !== profile.id && rec.handled_by !== profile.id)
        throw Error('כרטיס זה הועבר לצפייה בלבד');
      if (table === 'estate_records' && (rec.archived || 'estate_' + rec.kind !== r.kind)) throw Error('הכרטיס אינו זמין');
      const sheet = await loadMeetingSheet();
      if (r.kind === 'business') await sheet.openFromBusiness(rec);
      else if (r.kind === 'lead') await sheet.openFromLead(rec);
      else await sheet.openFromEstate(rec);
    } catch(e) { toast('דף הפגישה לא נפתח: ' + (e.message || e)); }
  }
  function placeMenu() {
    if (!menuEl || !menuBtn) return;
    const rect = menuBtn.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = window.innerHeight, m = 8;
    const { width, height } = menuEl.getBoundingClientRect();
    const below = vh - m - rect.bottom - 4, above = rect.top - m - 4;
    const top = height > below && above > below ? rect.top - 4 - height : rect.bottom + 4;
    menuEl.style.top = Math.max(m, Math.min(top, vh - m - height)) + 'px';
    menuEl.style.left = Math.max(m, Math.min(rect.left, vw - m - width)) + 'px';
  }
  function item(label, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.textContent = label;
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); closeMenu(); fn(); });
    return b;
  }
  function note(text, cls) {
    const n = document.createElement('div');
    n.className = 'gs-menu-note' + (cls ? ' ' + cls : '');
    n.textContent = text;
    return n;
  }
  async function openMenu(btn, r) {
    if (menuBtn === btn) { closeMenu(true); return; }
    closeMenu();
    menuBtn = btn;
    btn.setAttribute('aria-expanded', 'true');
    const el = document.createElement('div');
    el.className = 'gs-menu';
    el.setAttribute('role', 'menu');
    el.addEventListener('click', e => e.stopPropagation());
    const head = document.createElement('div');
    head.className = 'gs-menu-head';
    head.textContent = r.title || 'פעולות';
    el.appendChild(head);
    el.appendChild(note('טוען פעולות…'));
    document.body.appendChild(el);
    menuEl = el;
    placeMenu();

    const [rec, profile] = await Promise.all([loadDetail(r), getProfile()]);
    myCard(); // טעינה מוקדמת, כדי שלחיצה על «כרטיס ביקור» תהיה מיידית
    if (menuEl !== el) return; // נסגר או נפתח תפריט אחר בינתיים
    el.querySelectorAll('.gs-menu-note').forEach(n => n.remove());

    const href = cardHref(r.href);
    if (href !== '#') el.appendChild(item('📂 פתח כרטיס', () => { location.href = href; }));
    if (supportsMeeting(r)) el.appendChild(item('דף לפגישה · צפייה והדפסה', () => openMeeting(r)));

    const canAgreement = ['lead', 'business', 'broker'].includes(r.kind);
    if (canAgreement && rec) {
      if (!canSendAgreement(profile)) el.appendChild(note('אין לך הרשאה לשליחת הסכמים'));
      else if (rec.agreement_status === SIGNED) {
        el.appendChild(note('✅ יש הסכם חתום', 'gs-menu-ok'));
        el.appendChild(item('📄 שלח הסכם נוסף', () => sendAgreement(r, rec)));
      } else {
        const label = r.kind === 'business' ? '📄 שלח הסכם לבעל העסק'
          : rec.agreement_status === SENT ? '📄 שלח הסכם שוב (כבר נשלח פעם)' : '📄 שלח הסכם';
        el.appendChild(item(label, () => sendAgreement(r, rec)));
      }
    } else if (canAgreement && !rec) {
      el.appendChild(note('לא ניתן לטעון את פרטי הרשומה'));
    }

    if (r.kind === 'subscriber') {
      const leadId = await vipLeadId(r.id);
      if (menuEl !== el) return;
      r.__leadId = leadId;
      if (leadId) {
        el.appendChild(note('✅ יש לו כבר כרטיס קונה', 'gs-menu-ok'));
        el.appendChild(item('👤 פתח כרטיס קונה', () => { location.href = 'leads.html?open=' + encodeURIComponent(leadId); }));
      } else {
        el.appendChild(item('👤 צור כרטיס קונה', () => vipMoveToBuyers(r)));
      }
      if (canSendAgreement(profile)) el.appendChild(item('📄 שלח הסכם התקשרות', () => vipSendAgreement(r)));
      else el.appendChild(note('אין לך הרשאה לשליחת הסכמים'));
    }

    const phone = ['task','match'].includes(r.kind) ? '' : rec ? (r.kind === 'business' ? rec.owner_phone : (rec.phone || rec.phone2)) : phoneFromSubtitle(r.subtitle);
    const wa = waDigits(phone);
    if (wa) {
      el.appendChild(item('💳 שלח כרטיס ביקור (וואטסאפ)', () => sendCard(phone)));
      el.appendChild(item('💬 וואטסאפ', () => window.open('https://wa.me/' + wa, '_blank', 'noopener')));
    }
    if (phone && String(phone).replace(/\D/g, '').length >= 7) {
      const dial = String(phone).replace(/[^\d+]/g, '');
      el.appendChild(item('📞 חייג ' + phone, () => { location.href = 'tel:' + dial; }));
    }
    if (!wa && !phone) el.appendChild(note('אין מספר טלפון ברשומה'));
    placeMenu();
    const first = el.querySelector('button');
    if (first && document.activeElement === btn) first.focus({ preventScroll: true });
  }

  document.addEventListener('click', e => {
    if (menuEl && !menuEl.contains(e.target) && !(menuBtn && menuBtn.contains(e.target))) closeMenu();
  });
  document.addEventListener('keydown', e => {
    if (!menuEl) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...menuEl.querySelectorAll('button')];
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement);
      const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i <= 0 ? items.length - 1 : i - 1);
      items[next].focus();
    }
  }, true);
  window.addEventListener('resize', () => closeMenu());
  window.addEventListener('scroll', e => { if (menuEl && !(e.target instanceof Node && menuEl.contains(e.target))) closeMenu(); }, true);

  // All callers use the same paginated endpoint. Abort obsolete requests and distinguish
  // timeouts / access errors from a genuine empty result.
  async function searchPage(q, offset, controller) {
    const req = window.supabaseClient.rpc('bsd_unified_search_v2', { p_q: q, p_limit: PAGE_LIMIT, p_offset: offset });
    const request = typeof req.abortSignal === 'function' ? req.abortSignal(controller.signal) : req;
    let timeout;
    try {
      const {data, error} = await Promise.race([request, new Promise((_, reject) => {
        timeout = setTimeout(() => { controller.abort(); reject(new Error('search timeout')); }, REQUEST_TIMEOUT_MS);
      })]);
      if (error) throw error;
      const rows = data || [];
      return {rows, total: Number(rows[0]?.total_count || 0)};
    } finally { clearTimeout(timeout); }
  }

  function mount(host) {
    if (!host || host.dataset.gsReady) return;
    host.dataset.gsReady = '1';
    injectStyle();
    host.innerHTML = `<div class="gs-wrap" id="gsWrap">
      <div class="gs-shell"><div class="gs-inner">
        <span class="gs-icon" aria-hidden="true">🔎</span>
        <input id="gsInput" class="gs-input" type="search" autocomplete="off" spellcheck="false" enterkeyhint="search"
          placeholder="חפש בכל המערכת: שם, טלפון, מילה, ספרה, קוד או הערה" aria-label="חיפוש בכל המערכת" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="gsPanel">
        <button type="button" class="gs-clear" id="gsClear" title="ניקוי" aria-label="ניקוי">✕</button>
      </div></div>
      <div class="gs-panel" id="gsPanel" role="listbox"></div>
      <div class="gs-hint">חיפוש בשמות, טלפונים, הערות, שיחות, משימות והתאמות · מציג את מיקום הרשומה · לפי ההרשאות שלך</div>
    </div>`;
    const wrap = host.querySelector('#gsWrap');
    const input = host.querySelector('#gsInput');
    const panel = host.querySelector('#gsPanel');
    let timer = null, seq = 0, results = [], active = -1, offset = 0, total = 0, controller = null;

    const close = () => {
      closeMenu();
      wrap.classList.remove('open');
      input.setAttribute('aria-expanded', 'false');
      setActive(-1);
    };
    const openPanel = () => { wrap.style.setProperty('--gs-top', Math.min(window.innerHeight-170,Math.round(wrap.getBoundingClientRect().bottom+8))+'px'); wrap.classList.add('open'); input.setAttribute('aria-expanded', 'true'); };
    const setActive = i => {
      const rows = panel.querySelectorAll('.gs-row');
      active = Math.max(-1, Math.min(i, rows.length - 1));
      rows.forEach((row, index) => {
        row.classList.toggle('on', index === active);
        row.setAttribute('aria-selected', String(index === active));
      });
      if (active >= 0) {
        input.setAttribute('aria-activedescendant', rows[active].id);
        rows[active].scrollIntoView({ block: 'nearest' });
      } else {
        input.removeAttribute('aria-activedescendant');
      }
    };
    const paint = (q, error = false, append = false) => {
      const before = panel.scrollTop;
      if (error && !results.length) panel.innerHTML = `<div class="gs-empty" role="alert">החיפוש לא הצליח כרגע. לחץ Enter כדי לנסות שוב.</div>`;
      else if (!results.length) panel.innerHTML = `<div class="gs-empty">לא נמצא דבר עבור «${esc(q)}»</div>`;
      else {
        const allFuzzy = results.every(x => x.fuzzy);
        let html = allFuzzy
          ? `<div class="gs-nomatch">לא נמצאה התאמה מדויקת ל«${esc(q)}»</div><div class="gs-sep">אולי התכוונת:</div>`
          : '';
        html += `<div class="gs-count" role="status">מציג ${results.length} מתוך ${total} תוצאות</div>`;
        let sepShown = allFuzzy;
        results.forEach((r, i) => {
          if (r.fuzzy && !sepShown && i > 0) { html += '<div class="gs-sep">אולי התכוונת:</div>'; sepShown = true; }
          html += rowHtml(r, i, q);
        });
        if (error) html += '<div class="gs-empty" role="alert">טעינת התוצאות הנוספות לא הצליחה. נסה שוב.</div>';
        if (offset < total) html += `<button type="button" class="gs-moreall" data-gs-moreall="1">הצג עוד תוצאות (${total - offset})</button>`;
        panel.innerHTML = html;
      }
      setActive(-1);
      panel.scrollTop = append ? before : 0;
    };
    async function run(q, my, append = false) {
      if (controller) controller.abort();
      controller = new AbortController();
      try {
        const page = await searchPage(q, append ? offset : 0, controller);
        if (my !== seq || !host.isConnected) return;
        const located = await addLocations(page.rows);
        if (my !== seq || !host.isConnected) return;
        if (!append) { results = []; offset = 0; }
        offset += page.rows.length;
        total = page.rows.length ? Math.max(offset, page.total) : offset;
        const seen = new Set(results.map(r => r.kind + ':' + r.id));
        for (const r of located) {
          const key = r.kind + ':' + r.id;
          if (!seen.has(key)) { results.push(r); seen.add(key); }
        }
        paint(q, false, append);
      } catch (e) {
        if (my !== seq || !host.isConnected) return;
        console.error('global search failed', e && e.message);
        paint(q, true, append);
      }
    }
    function startSearch(immediate = false) {
      const q = input.value.trim();
      wrap.classList.toggle('has-q', !!input.value);
      clearTimeout(timer);
      const my = ++seq;
      if (controller) controller.abort();
      results = []; offset = 0; total = 0;
      setActive(-1);
      if (q.length < MIN) { close(); panel.innerHTML = ''; return; }
      panel.innerHTML = '<div class="gs-empty" role="status">מחפש בכל המערכת…</div>';
      openPanel();
      if (immediate) run(q, my);
      else timer = setTimeout(() => run(q, my), DEBOUNCE_MS);
    }
    input.addEventListener('input', () => startSearch());
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (!wrap.classList.contains('open') && results.length) openPanel(); setActive(active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        const pick = active >= 0 ? results[active] : null;
        if (pick && wrap.classList.contains('open')) { const h = cardHref(pick.href); if (h !== '#') location.href = h; }
        else if (input.value.trim()) startSearch(true);
      } else if (e.key === 'Escape') { close(); }
    });
    panel.addEventListener('click', e => {
      const all = e.target.closest('[data-gs-moreall]');
      if (all) {
        e.preventDefault(); e.stopPropagation();
        const q = input.value.trim();
        if (q.length < MIN) return;
        const my = ++seq;
        all.disabled = true; all.textContent = 'טוען תוצאות נוספות…';
        run(q, my, true);
        return;
      }
      const more = e.target.closest('[data-gs-more]');
      const meeting = e.target.closest('[data-gs-meeting]');
      if (meeting) {
        e.preventDefault(); e.stopPropagation();
        const r = results[Number(meeting.dataset.gsMeeting)];
        if (r) { meeting.disabled=true; openMeeting(r).finally(()=>{if(meeting.isConnected) meeting.disabled=false;}); }
        return;
      }
      if (!more) return;
      e.preventDefault();
      e.stopPropagation();
      const r = results[Number(more.dataset.gsMore)];
      if (r) openMenu(more, r);
    });
    input.addEventListener('focus', () => { if (input.value.trim().length >= MIN && panel.innerHTML) openPanel(); });
    host.querySelector('#gsClear').addEventListener('click', () => {
      input.value = '';
      input.dispatchEvent(new Event('input'));
      input.focus();
    });
    const outside = e => { if (!host.isConnected) { document.removeEventListener('click',outside); return; } if (!wrap.contains(e.target) && !(menuEl && menuEl.contains(e.target))) close(); };
    document.addEventListener('click', outside);
  }

  // ───── «לא נמצא במסך הזה» (13.12.2026, בקשת ברוך) ─────
  // כשהחיפוש ברשימה (עסקים / קונים / לידים) מחזיר 0 שורות, מציגים מתחת להודעה
  // איפה במערכת כן נמצאו התאמות (ארכיון, לקוחות בטיפול, מסך אחר) עם קישור ישיר.
  // אותו מנוע ואותן הרשאות כמו החיפוש הכללי. קריאה בלבד.
  let elseTimer = null, elseSeq = 0, elseController = null;
  function elsewhere(q, host) {
    clearTimeout(elseTimer);
    const my = ++elseSeq;
    if (elseController) elseController.abort();
    q = String(q || '').trim();
    if (!host || q.length < MIN || !window.supabaseClient) return;
    injectStyle();
    const box = document.createElement('div');
    box.className = 'gs-else';
    box.setAttribute('role', 'status');
    box.textContent = 'בודק אם יש התאמות במקומות אחרים במערכת…';
    host.appendChild(box);
    elseTimer = setTimeout(async () => {
      try {
        elseController = new AbortController();
        const page = await searchPage(q, 0, elseController);
        if (my !== elseSeq || !box.isConnected) return;
        const data = page.rows;
        const rows = (data || []).filter(r => !r.fuzzy);
        const fuzzy = (data || []).filter(r => r.fuzzy);
        const list = rows.length ? rows : fuzzy;
        if (!list.length) { box.innerHTML = `<div class="gs-else-h">גם בשאר המערכת לא נמצא דבר עבור «${esc(q)}»</div>`; return; }
        const head = rows.length
          ? `אין תוצאה במסך הזה · ${rows.length === 1 ? 'נמצאה תוצאה אחת' : 'נמצאו ' + page.total + ' תוצאות'} במקומות אחרים במערכת:`
          : `לא נמצאה התאמה מדויקת ל«${esc(q)}» · אולי התכוונת:`;
        box.innerHTML = `<div class="gs-else-h">${head}</div>` + list.slice(0, 8).map(r => {
          const h = cardHref(r.href);
          return `<a href="${esc(h)}"><span class="gs-else-t">${hl(r.title, q)}</span>`
            + `<span class="gs-else-l">(${esc(r.location || '')})</span>${whereHtml(r)}</a>`;
        }).join('') + (page.total > 8 ? `<div class="gs-else-more">ועוד ${page.total - 8} - לכל התוצאות השתמש בחיפוש הכללי בראש המסך</div>` : '');
      } catch (e) {
        if (my !== elseSeq || !box.isConnected) return;
        box.textContent = 'לא ניתן לבדוק כרגע אם יש התאמות במקומות אחרים במערכת.';
      }
    }, 350);
  }

  window.BSDGlobalSearch = { mount, elsewhere, openMeeting, cardHref, presenceHtml };
  function auto() { const host = document.getElementById('globalSearch'); if (host) mount(host); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto();
})();
