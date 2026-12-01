// 01.12.2026 (בקשת ברוך): דוח הדפסה / PDF למסך «התאמות AI חכמות».
// אחרי סריקה - כפתור «הדפס / שמור PDF» פותח דף ארוך ומעוצב בתבנית BSD:
// טבלת אנשי קשר מרוכזת (טלפונים, מי הזין, איזה סוכן מטפל) ואחריה כרטיס מלא לכל התאמה
// (מה הקונה ביקש, למה מתאים, מה לא תואם לבקשה). הדוח מציג בדיוק את מה שמסונן כרגע במסך.
// לא נוגע בלוגיקה הקיימת של המסך - קורא רק את DATA / filtered() / TARGET_TYPE הקיימים.
(function(){
  const HE_MONTHS = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
  const e = s => (s === undefined || s === null) ? '' : String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cssStr = s => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  function jlmParts(d){
    const f = new Intl.DateTimeFormat('en-GB', { timeZone:'Asia/Jerusalem', year:'numeric', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false });
    const p = {}; f.formatToParts(d).forEach(x => { p[x.type] = x.value; });
    return p;
  }
  function heDate(d){ const p = jlmParts(d); return Number(p.day) + ' ' + HE_MONTHS[Number(p.month) - 1] + ' ' + p.year; }
  function heTime(d){ const p = jlmParts(d); return p.hour + ':' + p.minute; }
  function fmtMoney(n){ return (typeof money === 'function') ? money(n) : (n ? Number(n).toLocaleString('he-IL') + ' ₪' : ''); }
  const BUCKET_TXT = { high:'75% ומעלה', good:'61%–74%', mid:'50%–60%', low:'מתחת ל-50%', all:'כל הטווחים' };
  const LVL = { high:'גבוהה', good:'טובה', mid:'בינונית', low:'חלשה' };
  const LVL_COLOR = { high:'#1e7b4f', good:'#1d5fa8', mid:'#b07a00', low:'#6b7280' };

  // שמות משתמשים + "מטפל" לכל קונה/עסק. אם אין הרשאה לקריאה - פשוט לא מציגים מטפל.
  async function loadPeople(list){
    const out = { users: {}, leads: {}, biz: {} };
    const db = window.supabaseClient;
    if (!db) return out;
    try {
      const { data } = await db.rpc('get_active_users_basic');
      (data || []).forEach(u => { out.users[u.id] = (u.full_name && u.full_name.trim()) ? u.full_name.trim() : (u.email || ''); });
    } catch(_e) {}
    const buyerIds = [...new Set(list.map(s => s.buyer_id).filter(Boolean))];
    const bizIds = [...new Set(list.map(s => s.business_id).filter(Boolean))];
    const chunks = (arr, n) => { const r = []; for (let i = 0; i < arr.length; i += n) r.push(arr.slice(i, i + n)); return r; };
    try {
      for (const part of chunks(buyerIds, 150)){
        const { data } = await db.from('leads').select('id,handled_by,created_by').in('id', part);
        (data || []).forEach(r => { out.leads[r.id] = r; });
      }
    } catch(_e) {}
    try {
      for (const part of chunks(bizIds, 150)){
        const { data } = await db.from('businesses').select('id,handled_by,created_by').in('id', part);
        (data || []).forEach(r => { out.biz[r.id] = r; });
      }
    } catch(_e) {}
    return out;
  }
  function agentLine(info, rec, people){
    const parts = [];
    const origin = window.BSDOrigin ? window.BSDOrigin.text(info) : '';
    const ownOrigin = origin && origin !== 'מקור לא תועד' && origin !== 'פרטי המקור שמורים להנהלת BSD';
    const hasWho = /הובא על ידי|הוזן על ידי/.test(origin || '');
    if (rec){
      const creator = rec.created_by && people.users[rec.created_by];
      if (!hasWho && creator) parts.push('הוזן על ידי: ' + creator);
    }
    if (ownOrigin || origin === 'פרטי המקור שמורים להנהלת BSD') parts.push(origin);
    if (rec){
      const handler = rec.handled_by && people.users[rec.handled_by];
      if (handler) parts.push('סוכן מטפל: ' + handler);
    }
    return parts.join(' · ') || 'מקור לא תועד';
  }
  function shortAgent(info, rec, people){
    const handler = rec && rec.handled_by && people.users[rec.handled_by];
    const ref = info && (info.referred_by_agent_name || info.origin_entered_by_name);
    const creator = rec && rec.created_by && people.users[rec.created_by];
    const who = ref || creator || '';
    if (handler && who && handler !== who) return e(who) + '<br><small>מטפל: ' + e(handler) + '</small>';
    return e(handler || who || '—');
  }
  function phonesHtml(list){
    const p = list.filter(Boolean);
    if (!p.length) return '<span class="smr-muted">—</span>';
    return p.map(x => '<span dir="ltr" class="smr-phone">' + e(x) + '</span>').join('<br>');
  }
  function ul(items, empty){
    if (!items || !items.length) return '<div class="smr-muted">' + e(empty) + '</div>';
    return '<ul>' + items.map(x => '<li>' + e(x) + '</li>').join('') + '</ul>';
  }

  function subjectBlock(sideBiz, first, people){
    if (!first) return '';
    if (sideBiz){
      const z = first.business_info || {};
      const rec = people.biz[first.business_id];
      const facts = [
        z.number && ['מספר עסק', z.number], z.sector && ['תחום', z.sector], z.city && ['עיר', z.city],
        z.asking_price && ['מחיר מבוקש', fmtMoney(z.asking_price)], z.annual_revenue && ['מחזור שנתי', fmtMoney(z.annual_revenue)],
        z.net_profit && ['רווח שנתי', fmtMoney(z.net_profit)], z.owner_phone && ['טלפון בעל העסק', z.owner_phone], z.website && ['אתר', z.website]
      ].filter(Boolean);
      return `<section class="smr-subject"><div class="smr-subject-h">🏪 העסק: ${e(first.business)}</div>
        <div class="smr-facts">${facts.map(f => `<div><span>${e(f[0])}</span><b ${/טלפון|אתר/.test(f[0]) ? 'dir="ltr"' : ''}>${e(f[1])}</b></div>`).join('')}</div>
        <div class="smr-agent">${e(agentLine(z, rec, people))}</div>
        ${first.business_brief && first.business_brief.looking ? `<div class="smr-brief">${e(first.business_brief.looking)}</div>` : ''}</section>`;
    }
    const b = first.buyer_info || {};
    const rec = people.leads[first.buyer_id];
    const facts = [
      b.client_number && ['מספר לקוח', b.client_number], b.city && ['עיר', b.city], b.phone && ['טלפון', b.phone],
      b.phone2 && ['טלפון נוסף', b.phone2], b.email && ['מייל', b.email], b.agreement_status && ['הסכם', b.agreement_status]
    ].filter(Boolean);
    const brief = first.buyer_brief || {};
    return `<section class="smr-subject"><div class="smr-subject-h">👤 הקונה: ${e(first.buyer)}</div>
      <div class="smr-facts">${facts.map(f => `<div><span>${e(f[0])}</span><b ${/טלפון|מייל/.test(f[0]) ? 'dir="ltr"' : ''}>${e(f[1])}</b></div>`).join('')}</div>
      <div class="smr-agent">${e(agentLine(b, rec, people))}</div>
      ${brief.looking || brief.latest ? `<div class="smr-brief"><b>מה הקונה ביקש:</b> ${e(brief.looking || '')}${brief.latest ? '<br>' + e(brief.latest) : ''}</div>` : ''}</section>`;
  }

  function contactsTable(sideBiz, list, people){
    const rows = list.map((s, i) => {
      const b = s.buyer_info || {}, z = s.business_info || {};
      const bucket = window.BSDSmartPick.scoreBucket(s.score);
      const status = s._existing ? ('קיימת' + (s.existing_match && s.existing_match.status ? ' · ' + s.existing_match.status : '')) : 'הצעה חדשה';
      if (sideBiz){
        return `<tr><td>${i + 1}</td><td><span class="smr-pill" style="background:${LVL_COLOR[bucket]}">${s.score}%</span></td>
          <td><b>${e(s.buyer)}</b>${b.client_number ? '<br><small>' + e(b.client_number) + '</small>' : ''}${b.city ? '<br><small>' + e(b.city) + '</small>' : ''}</td>
          <td>${phonesHtml([b.phone, b.phone2])}${b.email ? '<br><small dir="ltr">' + e(b.email) + '</small>' : ''}</td>
          <td>${shortAgent(b, people.leads[s.buyer_id], people)}</td><td><small>${e(status)}</small></td></tr>`;
      }
      return `<tr><td>${i + 1}</td><td><span class="smr-pill" style="background:${LVL_COLOR[bucket]}">${s.score}%</span></td>
        <td><b>${e(s.business)}</b>${z.number ? '<br><small>' + e(z.number) + '</small>' : ''}<br><small>${e([z.sector, z.city].filter(Boolean).join(' · '))}</small></td>
        <td>${z.asking_price ? e(fmtMoney(z.asking_price)) : '—'}</td>
        <td>${phonesHtml([z.owner_phone])}</td>
        <td>${shortAgent(z, people.biz[s.business_id], people)}</td><td><small>${e(status)}</small></td></tr>`;
    }).join('');
    const head = sideBiz
      ? '<th>#</th><th>ציון</th><th>קונה</th><th>טלפון / מייל</th><th>הוזן ע״י / סוכן</th><th>מצב</th>'
      : '<th>#</th><th>ציון</th><th>עסק</th><th>מחיר מבוקש</th><th>טלפון בעל העסק</th><th>הוזן ע״י / סוכן</th><th>מצב</th>';
    return `<section><h2 class="smr-h2">📇 ריכוז אנשי קשר</h2><table class="smr-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></section>`;
  }

  function matchCard(sideBiz, s, i, people){
    const b = s.buyer_info || {}, z = s.business_info || {};
    const bucket = window.BSDSmartPick.scoreBucket(s.score);
    const brief = s.buyer_brief || {};
    const bizBrief = s.business_brief || {};
    const buyerRec = people.leads[s.buyer_id], bizRec = people.biz[s.business_id];
    const buyerBox = `<div class="smr-party"><div class="smr-party-h">👤 ${e(s.buyer)} ${b.client_number ? '<small>' + e(b.client_number) + '</small>' : ''}</div>
      <div class="smr-party-l">${b.city ? '📍 ' + e(b.city) + ' &nbsp; ' : ''}${b.phone ? '📞 <span dir="ltr">' + e(b.phone) + '</span> &nbsp; ' : ''}${b.phone2 ? '📞 <span dir="ltr">' + e(b.phone2) + '</span> &nbsp; ' : ''}${b.email ? '✉️ <span dir="ltr">' + e(b.email) + '</span>' : ''}</div>
      <div class="smr-agent">${e(agentLine(b, buyerRec, people))}</div></div>`;
    const bizBox = `<div class="smr-party"><div class="smr-party-h">🏪 ${e(s.business)} ${z.number ? '<small>' + e(z.number) + '</small>' : ''}</div>
      <div class="smr-party-l">${e([z.sector, z.city].filter(Boolean).join(' · '))}${z.asking_price ? ' &nbsp; 💰 ' + e(fmtMoney(z.asking_price)) : ''}${z.owner_phone ? ' &nbsp; 📞 בעל העסק: <span dir="ltr">' + e(z.owner_phone) + '</span>' : ''}</div>
      <div class="smr-agent">${e(agentLine(z, bizRec, people))}</div></div>`;
    const asked = (brief.looking || brief.latest)
      ? `<div class="smr-box asked"><h4>🎯 מה הקונה ביקש</h4><div>${e(brief.looking || '')}${brief.latest ? '<div class="smr-muted" style="margin-top:4px">' + e(brief.latest) + '</div>' : ''}</div></div>` : '';
    const bizAbout = (!sideBiz && bizBrief.looking) ? `<div class="smr-box about"><h4>🏪 על העסק</h4><div>${e(bizBrief.looking)}</div></div>` : '';
    const facts = [
      z.annual_revenue && 'מחזור שנתי: ' + fmtMoney(z.annual_revenue),
      z.net_profit && 'רווח שנתי: ' + fmtMoney(z.net_profit),
      b.agreement_status && 'הסכם עם הקונה: ' + b.agreement_status,
      s._existing && ('כבר קיימת כהתאמה' + (s.existing_match && s.existing_match.status ? ' · ' + s.existing_match.status : ''))
    ].filter(Boolean);
    return `<article class="smr-card">
      <div class="smr-card-top">
        <div class="smr-score" style="background:${LVL_COLOR[bucket]}">${s.score}%<small>${LVL[bucket] || ''}</small></div>
        <div class="smr-card-title"><div class="smr-num">התאמה ${i + 1}</div><div class="smr-sum">${e(s.summary)}</div></div>
      </div>
      <div class="smr-parties">${sideBiz ? buyerBox : bizBox}</div>
      ${asked}${bizAbout}
      <div class="smr-cols">
        <div class="smr-box why"><h4>✅ למה זה מתאים</h4>${ul(s.why, '—')}</div>
        <div class="smr-box cav"><h4>⚠️ מה לא תואם לבקשת הקונה / לשים לב</h4>${ul(s.caveats, 'לא נמצא פער מול מה שהקונה ביקש.')}</div>
      </div>
      ${facts.length ? `<div class="smr-foot-facts">${facts.map(f => '<span>' + e(f) + '</span>').join('')}</div>` : ''}
    </article>`;
  }

  function styles(dateTxt){
    const tagline = 'עסקים טובים יוצרים הזדמנויות. החלטות נכונות הופכות אותן להצלחה.';
    const contact = 'www.bsd-bbi.co.il | info@bsd-bbi.co.il | 077-4446707';
    return `
    #smReport{position:fixed;inset:0;z-index:10000;background:#e9e6dc;overflow:auto;-webkit-overflow-scrolling:touch;font-family:'Heebo','Rubik','Arial Hebrew',Arial,sans-serif;color:#1f2533;direction:rtl;}
    .smr-toolbar{position:sticky;top:0;z-index:2;display:flex;gap:8px;justify-content:center;flex-wrap:wrap;align-items:center;background:#17365D;padding:10px;box-shadow:0 4px 14px rgba(0,0,0,.25);}
    .smr-toolbar button{border:0;border-radius:10px;padding:10px 18px;font-family:inherit;font-size:.95rem;font-weight:800;cursor:pointer;}
    .smr-toolbar .p{background:#C89B2C;color:#17365D;} .smr-toolbar .c{background:#fff;color:#17365D;}
    .smr-toolbar span{color:#d9dfec;font-size:.8rem;}
    .smr-page{max-width:820px;margin:18px auto 40px;background:#fff;padding:26px 30px 20px;box-shadow:0 8px 30px rgba(0,0,0,.12);border-radius:6px;}
    .smr-version{font-size:11px;color:#6c7488;text-align:left;direction:rtl;margin-bottom:6px;}
    .smr-head{display:flex;align-items:center;gap:14px;border-bottom:3px solid #C89B2C;padding-bottom:12px;margin-bottom:14px;}
    .smr-head img{width:78px;height:78px;object-fit:contain;}
    .smr-brand b{display:block;color:#17365D;font-size:19px;letter-spacing:.5px;}
    .smr-brand span{display:block;color:#C89B2C;font-size:13px;font-weight:700;margin-top:3px;}
    .smr-title{font-size:23px;color:#17365D;margin:6px 0 4px;border-inline-start:5px solid #C89B2C;padding-inline-start:10px;}
    .smr-sub{color:#4b5263;font-size:13px;line-height:1.6;margin-bottom:12px;}
    .smr-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0 16px;}
    .smr-kpis div{border:1px solid #e6dfca;border-radius:10px;padding:8px;text-align:center;background:#fbf8ef;}
    .smr-kpis b{display:block;font-size:20px;color:#17365D;} .smr-kpis span{font-size:11.5px;color:#5d6577;}
    .smr-subject{border:1px solid #d9e1ee;background:#f4f7fb;border-radius:12px;padding:12px 14px;margin-bottom:16px;}
    .smr-subject-h{font-size:17px;font-weight:800;color:#17365D;margin-bottom:8px;}
    .smr-facts{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 14px;font-size:13px;}
    .smr-facts span{display:block;color:#6c7488;font-size:11.5px;} .smr-facts b{color:#17365D;}
    .smr-agent{margin-top:6px;font-size:12.5px;color:#8a5a00;font-weight:700;}
    .smr-brief{margin-top:8px;font-size:13px;line-height:1.6;background:#fff;border-radius:8px;padding:8px 10px;border:1px solid #e3e8f1;}
    .smr-h2{font-size:17px;color:#17365D;margin:18px 0 8px;padding-bottom:4px;border-bottom:1px solid #e6dfca;}
    .smr-table{width:100%;border-collapse:collapse;font-size:12.5px;}
    .smr-table th{background:#17365D;color:#fff;padding:7px 6px;text-align:right;font-weight:700;}
    .smr-table td{border-bottom:1px solid #ece6d4;padding:7px 6px;vertical-align:top;line-height:1.45;}
    .smr-table tr:nth-child(even) td{background:#fbfaf6;}
    .smr-table tr{break-inside:avoid;page-break-inside:avoid;}
    .smr-pill{display:inline-block;color:#fff;border-radius:999px;padding:2px 8px;font-weight:800;font-size:12px;}
    .smr-phone{font-weight:700;white-space:nowrap;}
    .smr-muted{color:#7b8293;font-size:12.5px;}
    .smr-card{border:1px solid #e2dccb;border-radius:12px;padding:12px 14px;margin:12px 0;break-inside:avoid;page-break-inside:avoid;}
    .smr-card-top{display:flex;gap:12px;align-items:flex-start;}
    .smr-score{flex:none;width:58px;height:58px;border-radius:50%;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:800;font-size:16px;line-height:1;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
    .smr-score small{font-size:10px;margin-top:3px;}
    .smr-num{font-size:12px;color:#C89B2C;font-weight:800;}
    .smr-sum{font-size:13.5px;line-height:1.6;color:#2f3647;}
    .smr-parties{margin:10px 0 6px;}
    .smr-party{background:#f7f5ee;border-radius:9px;padding:8px 10px;}
    .smr-party-h{font-weight:800;color:#17365D;font-size:14.5px;} .smr-party-h small{color:#6c7488;font-weight:600;}
    .smr-party-l{font-size:12.5px;color:#2f3647;margin-top:3px;line-height:1.6;}
    .smr-cols{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;}
    .smr-box{border-radius:9px;padding:8px 10px;font-size:12.5px;line-height:1.55;margin-top:8px;}
    .smr-cols .smr-box{margin-top:0;}
    .smr-box h4{margin:0 0 5px;font-size:13px;}
    .smr-box ul{margin:0;padding-inline-start:16px;} .smr-box li{margin:3px 0;}
    .smr-box.why{background:#eef7f1;border:1px solid #cfe8d8;} .smr-box.why h4{color:#1e7b34;}
    .smr-box.cav{background:#fff7ea;border:1px solid #f1dcb2;} .smr-box.cav h4{color:#9a5a00;}
    .smr-box.asked{background:#f3f6fb;border:1px solid #d8e2f1;} .smr-box.asked h4{color:#1d5fa8;}
    .smr-box.about{background:#f7f5ee;border:1px solid #e6dfca;} .smr-box.about h4{color:#17365D;}
    .smr-foot-facts{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12px;color:#4b5263;margin-top:8px;}
    .smr-screen-foot{margin-top:22px;border-top:2px solid #C89B2C;padding-top:8px;text-align:center;font-size:12px;color:#17365D;line-height:1.7;background:#fff;}
    .smr-screen-foot b{display:block;font-size:13px;}
    @media (max-width:640px){
      .smr-page{padding:16px 12px;margin:8px;}
      .smr-kpis{grid-template-columns:repeat(2,1fr);} .smr-facts{grid-template-columns:repeat(2,1fr);} .smr-cols{grid-template-columns:1fr;}
      .smr-table{font-size:11.5px;} .smr-table th,.smr-table td{padding:5px 4px;}
    }
    @page{
      size:A4; margin:12mm 11mm 27mm 11mm;
      @bottom-center{content:"${cssStr(tagline)}\\A ${cssStr(contact)}";white-space:pre;direction:rtl;font-family:'Heebo','Rubik',Arial,sans-serif;font-size:8.5pt;color:#17365D;background:#fff;border-top:1.5px solid #C89B2C;vertical-align:middle;}
      @bottom-right{content:"${cssStr(dateTxt)}";direction:rtl;font-family:'Heebo','Rubik',Arial,sans-serif;font-size:8pt;color:#17365D;background:#fff;border-top:1.5px solid #C89B2C;vertical-align:middle;}
      @bottom-left{content:"עמוד " counter(page) " מתוך " counter(pages);direction:rtl;font-family:'Heebo','Rubik',Arial,sans-serif;font-size:8pt;color:#17365D;background:#fff;border-top:1.5px solid #C89B2C;vertical-align:middle;}
    }
    @media print{
      html,body{background:#fff !important;height:auto !important;overflow:visible !important;}
      body > *:not(#smReport){display:none !important;}
      #smReport{position:static !important;overflow:visible !important;background:#fff !important;}
      .smr-toolbar,.smr-screen-foot{display:none !important;}
      .smr-page{max-width:none;margin:0;padding:0;box-shadow:none;border-radius:0;}
      *{-webkit-print-color-adjust:exact;print-color-adjust:exact;}
    }`;
  }

  async function openReport(){
    if (typeof DATA === 'undefined' || !DATA || typeof filtered !== 'function'){ if (typeof toast === 'function') toast('קודם בחרו עסק או קונה וחפשו התאמות', true); return; }
    const list = filtered();
    if (!list.length){ if (typeof toast === 'function') toast('אין התאמות בטווח שנבחר להדפסה', true); return; }
    const btn = document.getElementById('smPrint');
    if (btn){ btn.disabled = true; btn.textContent = '⏳ מכין דוח…'; }
    try {
      const people = await loadPeople(list);
      const sideBiz = TARGET_TYPE === 'business';
      const now = new Date();
      const dateTxt = heDate(now);
      const first = list[0];
      const subjectName = sideBiz ? first.business : first.buyer;
      const bucketTxt = BUCKET_TXT[STATE.bucket || 'all'] || BUCKET_TXT.all;
      const extra = [];
      const ft = (document.getElementById('fText') || {}).value; if (ft) extra.push('חיפוש: ' + ft);
      const fs = (document.getElementById('fSector') || {}).value; if (fs) extra.push('תחום: ' + fs);
      const fresh = list.filter(s => !s._existing).length;
      const top = list.filter(s => s.score >= 75).length;
      const genAt = DATA.generated_at ? new Date(DATA.generated_at) : now;
      const producer = ((document.getElementById('headerUserInfo') || {}).textContent || '').trim();
      const html = `<div class="smr-toolbar"><button type="button" class="p" id="smrPrintBtn">🖨️ הדפס / שמור כ-PDF</button><button type="button" class="c" id="smrCloseBtn">✕ סגור</button><span>לשמירה כ-PDF: בחלון ההדפסה בחרו «שמור כ-PDF» כיעד</span></div>
      <div class="smr-page">
        <div class="smr-version">גרסה: ${e(dateTxt)} · ${e(heTime(now))}</div>
        <div class="smr-head"><img src="bsd_logo.png" alt="BSD"><div class="smr-brand"><b>BSD BUSINESS BROKERS ISRAEL</b><span>משביחים עסקים. מחברים הזדמנויות. מובילים עסקאות.</span></div></div>
        <h1 class="smr-title">דוח התאמות AI — ${e(subjectName)}</h1>
        <div class="smr-sub">${sideBiz ? 'קונים מתאימים לעסק' : 'עסקים מתאימים לקונה'} · טווח ציון: ${e(bucketTxt)}${extra.length ? ' · ' + e(extra.join(' · ')) : ''}<br>
          נבדקו ${e((DATA.stats || {}).buyers || 0)} קונים מול ${e((DATA.stats || {}).businesses || 0)} עסקים · הסריקה חושבה ב-${e(heDate(genAt))} ${e(heTime(genAt))}${producer ? ' · הופק על ידי: ' + e(producer) : ''}</div>
        <div class="smr-kpis"><div><b>${list.length}</b><span>התאמות בדוח</span></div><div><b>${top}</b><span>75% ומעלה</span></div><div><b>${fresh}</b><span>הצעות חדשות</span></div><div><b>${list.length - fresh}</b><span>קיימות כבר כהתאמה</span></div></div>
        ${subjectBlock(sideBiz, first, people)}
        ${contactsTable(sideBiz, list, people)}
        <h2 class="smr-h2">🔍 פירוט ההתאמות — סיבת ההתאמה ומה לא תואם</h2>
        ${list.map((s, i) => matchCard(sideBiz, s, i, people)).join('')}
        <div class="smr-screen-foot"><b>עסקים טובים יוצרים הזדמנויות. החלטות נכונות הופכות אותן להצלחה.</b><span dir="ltr">www.bsd-bbi.co.il | info@bsd-bbi.co.il | 077-4446707</span><br>${e(dateTxt)}</div>
      </div>`;
      closeReport();
      const st = document.createElement('style'); st.id = 'smReportStyle'; st.textContent = styles(dateTxt);
      document.head.appendChild(st);
      const box = document.createElement('div'); box.id = 'smReport'; box.innerHTML = html;
      document.body.appendChild(box);
      document.body.style.overflow = 'hidden';
      document.title = 'דוח התאמות AI - ' + subjectName + ' - ' + dateTxt;
      document.getElementById('smrPrintBtn').addEventListener('click', () => window.print());
      document.getElementById('smrCloseBtn').addEventListener('click', closeReport);
    } catch(err){
      if (typeof toast === 'function') toast('לא הצלחנו להכין את הדוח: ' + (err && err.message || err), true);
    } finally {
      if (btn){ btn.disabled = false; btn.textContent = '🖨️ הדפס / שמור PDF'; }
    }
  }
  function closeReport(){
    const r = document.getElementById('smReport'); if (r) r.remove();
    const s = document.getElementById('smReportStyle'); if (s) s.remove();
    document.body.style.overflow = '';
    document.title = 'CRM Connect360 - התאמות AI חכמות';
  }
  window.BSDSmartReport = { open: openReport, close: closeReport };
})();
