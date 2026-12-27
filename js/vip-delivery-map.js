(function () {
  'use strict';

  const pageSize = 50;
  const dateFormat = new Intl.DateTimeFormat('he-IL', {
    timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short'
  });
  const dateLabel = value => value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : 'מועד לא תועד';
  const numberLabel = value => Number(value).toLocaleString('he-IL');
  const businessCount = count => count === 1 ? 'עסק אחד' : numberLabel(count) + ' עסקים';
  const buyerCount = count => count === 1 ? 'קונה אחד' : numberLabel(count) + ' קונים';
  const sendCount = count => count === 1 ? 'שליחה אחת' : numberLabel(count) + ' שליחות';

  function groupPairs(pairs, mode) {
    const business = mode === 'business';
    const groups = new Map();
    for (const pair of pairs) {
      const id = business ? pair.business_number : pair.subscriber_id;
      if (!groups.has(id)) {
        groups.set(id, { id, name: business ? pair.business_name : pair.buyer_name, origin: business ? pair.business_origin : pair.buyer_origin, pairs: [] });
      }
      groups.get(id).pairs.push(pair);
    }
    return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'he') || a.id.localeCompare(b.id));
  }

  function sample(rows, params) {
    const pairs = new Map();
    const deliveries = [];
    for (const row of rows) {
      for (const send of row.sends || []) {
        const key = JSON.stringify([row.id, send.business_number]);
        if (!pairs.has(key)) {
          pairs.set(key, {
            subscriber_id: row.id, buyer_name: [row.first_name, row.last_name].filter(Boolean).join(' '),
            business_number: send.business_number, business_name: send.internal_name || send.business_number,
            send_count: 0, last_sent_at: send.sent_at
          });
        }
        const pair = pairs.get(key);
        pair.send_count++;
        if (send.sent_at > pair.last_sent_at) pair.last_sent_at = send.sent_at;
        if (row.id === params.p_subscriber_id && send.business_number === params.p_business_number) {
          deliveries.push(send);
        }
      }
    }
    if (params.p_subscriber_id) {
      const offset = params.p_offset || 0;
      deliveries.sort((a, b) => b.sent_at.localeCompare(a.sent_at));
      return { deliveries: deliveries.slice(offset, offset + pageSize) };
    }
    return {
      total_businesses: new Set([...pairs.values()].map(pair => pair.business_number)).size,
      pairs: [...pairs.values()]
    };
  }

  function create({ escape, request, onSummary }) {
    const panel = document.getElementById('vipMap');
    const controls = document.getElementById('vipMapControls');
    const status = document.getElementById('vipMapStatus');
    const select = document.getElementById('vipMapEntity');
    const label = document.getElementById('vipMapEntityLabel');
    const graph = document.getElementById('vipMapGraph');
    const details = document.getElementById('vipMapDetails');
    const detailTitle = document.getElementById('vipMapDetailsTitle');
    const detailRows = document.getElementById('vipMapDetailRows');
    const pager = document.getElementById('vipMapDetailPager');
    const prev = document.getElementById('vipMapDetailPrev');
    const next = document.getElementById('vipMapDetailNext');

    let overview;
    let pending;
    let failed = false;
    let demo;
    let mode = 'business';
    let selected = '';
    let displayedPairs = [];
    let activePair;
    let detailOffset = 0;
    let detailRequest = 0;

    function count() {
      return overview ? numberLabel(overview.total_businesses) : failed ? '—' : '…';
    }

    function clearDetails() {
      activePair = null;
      detailRequest++;
      details.hidden = true;
    }

    const ALL = '__all__';

    function diagram(group, byBusiness, base) {
      const destinationCount = (byBusiness ? buyerCount : businessCount)(group.pairs.length);
      return `<div class="vip-map-diagram ${byBusiness ? '' : 'vip-map-reverse'}" data-map-group="${escape(group.id)}">
        <div class="vip-map-anchor ${byBusiness ? 'vip-map-business' : 'vip-map-buyer'}">
          <span>${byBusiness ? 'עסק שנשלח' : 'קונה שקיבל'}</span>
          <strong>${escape(group.name)}</strong>${window.BSDOrigin?.html(group.origin) || ''}
          ${byBusiness ? `<span>${escape(group.id)}</span>` : ''}
          <span>${byBusiness ? 'נשלח אל ' : 'קיבל '}${destinationCount}</span>
        </div>
        <ul class="vip-map-branches" aria-label="${byBusiness ? 'קונים שקיבלו' : 'עסקים שנשלחו'}">
          ${group.pairs.map((pair, i) => { const index = base + i; return `<li>
            <span class="vip-map-arrow" aria-hidden="true"></span>
            <div class="vip-map-node ${byBusiness ? 'vip-map-buyer' : 'vip-map-business'}">
              <button type="button" class="vip-map-node-name" data-map-switch="${index}">
                <strong>${escape(byBusiness ? pair.buyer_name : pair.business_name)}</strong>${window.BSDOrigin?.html(byBusiness ? pair.buyer_origin : pair.business_origin) || ''}
                <span>${byBusiness ? '' : escape(pair.business_number) + ' · '}${sendCount(pair.send_count)} · ${escape(dateLabel(pair.last_sent_at))}</span>
              </button>
              <button type="button" class="vip-map-open" data-map-details="${index}"
                aria-label="מה נשלח למי: ${escape(pair.business_name)} אל ${escape(pair.buyer_name)}">מה נשלח למי</button>
            </div>
        </li>`; }).join('')}
        </ul>
      </div>`;
    }

    function paint() {
      // keep the details box outside the graph before re-rendering it
      if (details.parentNode !== panel) panel.append(details);
      const pairs = overview?.pairs || [];
      controls.hidden = pairs.length === 0;
      if (!pairs.length) {
        graph.innerHTML = '';
        clearDetails();
        return;
      }
      const byBusiness = mode === 'business';
      const groups = groupPairs(pairs, mode);
      const showAll = !selected || selected === ALL || !groups.some(item => item.id === selected);
      const shown = showAll ? groups : groups.filter(item => item.id === selected);
      selected = showAll ? ALL : selected;
      label.textContent = byBusiness ? 'בחירת עסק' : 'בחירת קונה';
      select.innerHTML = `<option value="${ALL}">${byBusiness ? 'כל העסקים' : 'כל הקונים'} (${numberLabel(groups.length)})</option>` +
        groups.map(item => {
          const reference = byBusiness ? ' · ' + item.id : '';
          return `<option value="${escape(item.id)}">${escape(item.name + reference)}</option>`;
        }).join('');
      select.value = selected;
      panel.querySelectorAll('[data-map-mode]').forEach(button => {
        button.setAttribute('aria-pressed', button.dataset.mapMode === mode);
      });
      displayedPairs = [];
      const html = shown.map(group => {
        const block = diagram(group, byBusiness, displayedPairs.length);
        displayedPairs.push(...group.pairs);
        return block;
      }).join('');
      graph.innerHTML = `<div class="vip-map-list${showAll ? ' vip-map-all' : ''}">${html}</div>`;
    }

    async function load(isDemo) {
      if (pending) return pending;
      demo = isDemo;
      failed = false;
      if (!overview) status.textContent = 'טוען את תרשים השליחות…';
      pending = (async () => {
        try {
          const result = await request({}, demo);
          const changed = JSON.stringify(result) !== JSON.stringify(overview);
          overview = result;
          status.textContent = result.pairs.length ? '' : 'עדיין אין עסקים שנשלחו לקוני VIP.';
          if (changed) {
            clearDetails();
            paint();
          }
        } catch {
          failed = true;
          status.textContent = 'תרשים השליחות לא נטען.';
          const retry = document.createElement('button');
          retry.type = 'button';
          retry.className = 'vip-map-open';
          retry.textContent = 'נסה שוב';
          retry.addEventListener('click', () => load(demo));
          status.append(' ', retry);
        } finally {
          pending = null;
          onSummary();
        }
      })();
      return pending;
    }

    function choose(nextMode, id = '') {
      mode = nextMode;
      selected = id;
      clearDetails();
      paint();
    }

    async function showDetails(pair, offset = 0, focus = false, anchor = null) {
      const token = ++detailRequest;
      activePair = pair;
      detailOffset = offset;
      details.hidden = false;
      if (anchor) anchor.after(details);
      detailTitle.textContent = pair.business_name + ' נשלח אל ' + pair.buyer_name;
      detailRows.textContent = 'טוען פרטי שליחה…';
      prev.disabled = true;
      next.disabled = true;
      pager.hidden = pair.send_count <= pageSize;
      if (focus) detailTitle.focus();
      try {
        const { deliveries } = await request({
          p_business_number: pair.business_number, p_subscriber_id: pair.subscriber_id, p_offset: offset
        }, demo);
        if (token !== detailRequest) return;
        detailRows.innerHTML = deliveries.length ? `<ul class="vip-map-send-list">${deliveries.map(send => `<li>
          <strong>${escape(dateLabel(send.sent_at))} · אימייל${Number(send.match_pct) > 0 ? ' · התאמה ' + escape(send.match_pct) + '%' : ''}</strong>
          ${send.recipient_email ? `<span>נמען <bdi>${escape(send.recipient_email)}</bdi></span>` : ''}
          ${send.subject ? `<span>נושא ההודעה · ${escape(send.subject)}</span>` : ''}
          ${send.file_name ? `<span>הקובץ שנשלח · ${escape(send.file_name)}</span>` : ''}
          ${send.match_reason ? `<span>סיבת ההתאמה · ${escape(send.match_reason)}</span>` : ''}
        </li>`).join('')}</ul>` : 'אין פרטי שליחה להצגה.';
        prev.disabled = offset === 0;
        next.disabled = offset + pageSize >= pair.send_count;
      } catch {
        if (token === detailRequest) detailRows.textContent = 'פרטי השליחה לא נטענו. אפשר לפתוח את הקשר שוב.';
      }
    }

    controls.addEventListener('click', event => {
      const button = event.target.closest('[data-map-mode]');
      if (button && button.dataset.mapMode !== mode) choose(button.dataset.mapMode, ALL);
    });
    select.addEventListener('change', () => choose(mode, select.value));
    graph.addEventListener('click', event => {
      const button = event.target.closest('[data-map-switch], [data-map-details]');
      if (!button) return;
      const pair = displayedPairs[Number(button.dataset.mapSwitch ?? button.dataset.mapDetails)];
      if (button.hasAttribute('data-map-details')) {
        showDetails(pair, 0, true, button.closest('.vip-map-diagram'));
      } else {
        const business = mode === 'business';
        choose(business ? 'buyer' : 'business', business ? pair.subscriber_id : pair.business_number);
        panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    prev.addEventListener('click', () => showDetails(activePair, detailOffset - pageSize));
    next.addEventListener('click', () => showDetails(activePair, detailOffset + pageSize));

    // In the subscriber card, keep the roster unchanged and show only this
    // customer's confirmed deliveries using the same permission-aware RPC.
    const cardRequests = new WeakMap();
    async function renderSubscriber(container, row, isDemo) {
      if (!container) return;
      const token = {};
      cardRequests.set(container, token);
      const current = () => container.isConnected && cardRequests.get(container) === token;
      const buyerName = [row.first_name, row.last_name].filter(Boolean).join(' ') || 'נרשם';
      const status = container.querySelector('[data-vip-card-status]');
      const body = container.querySelector('[data-vip-card-graph]');
      status.textContent = 'טוען עסקים שנשלחו ללקוח…';
      body.innerHTML = '';
      let pairs;
      try {
        const result = await request({}, isDemo);
        if (!Array.isArray(result?.pairs)) throw new Error('Invalid delivery overview');
        pairs = result.pairs.filter(pair => pair.subscriber_id === row.id)
          .sort((a,b) => (Date.parse(b.last_sent_at) || 0) - (Date.parse(a.last_sent_at) || 0) ||
            String(a.business_number).localeCompare(String(b.business_number)));
      } catch {
        if (!current()) return;
        status.textContent = 'לא ניתן לטעון את היסטוריית השליחות. ';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'vip-map-open';
        retry.textContent = 'נסה שוב';
        retry.onclick = () => renderSubscriber(container, row, isDemo);
        status.append(retry);
        return;
      }
      if (!current()) return;
      status.textContent = pairs.length ? businessCount(pairs.length) + ' · ' +
        sendCount(pairs.reduce((sum,pair) => sum + (Number(pair.send_count) || 0), 0)) : '';
      body.innerHTML = `<div dir="rtl" class="vip-map-diagram vip-map-reverse vip-card-diagram">
        <div class="vip-map-anchor vip-map-buyer">
          <span>לקוח VIP</span><strong>${escape(buyerName)}</strong>
          <span>${pairs.length ? 'קיבל ' + businessCount(pairs.length) : 'אין שליחות מאומתות'}</span>
        </div>
        <ul class="vip-map-branches" aria-label="עסקים שנשלחו ללקוח">
          ${pairs.length ? pairs.map((pair,i) => `<li>
            <span class="vip-map-arrow" aria-hidden="true"></span>
            <div class="vip-card-branch">
              <div class="vip-map-node vip-map-business">
                <button type="button" class="vip-map-node-name" data-card-pair="${i}" aria-expanded="false" aria-controls="vip-card-delivery-${i}">
                  <strong>${escape(pair.business_name || pair.business_number || 'עסק')}</strong>
                  <span>${escape(pair.business_number || '')} · ${sendCount(Number(pair.send_count))}</span>
                  <span>נשלח לאחרונה: ${escape(dateLabel(pair.last_sent_at))}</span>
                  <span class="vip-card-detail-label">פרטי שליחה</span>
                </button>
              </div>
              <div id="vip-card-delivery-${i}" class="vip-map-details vip-card-detail" hidden aria-live="polite"></div>
            </div>
          </li>`).join('') : '<li class="vip-card-empty">עדיין לא נמצאו עסקים שנשלחו ללקוח באימייל מאומת.</li>'}
        </ul>
      </div>`;
      for (const button of body.querySelectorAll('[data-card-pair]')) {
        const index = Number(button.dataset.cardPair);
        const pair = pairs[index];
        const detail = body.querySelector('#vip-card-delivery-' + index);
        let detailToken = 0;
        let offset = 0;
        async function page(nextOffset) {
          const requestToken = ++detailToken;
          detail.textContent = 'טוען פרטי שליחה…';
          try {
            const result = await request({ p_business_number: pair.business_number,
              p_subscriber_id: row.id, p_offset: nextOffset }, isDemo);
            if (!Array.isArray(result?.deliveries)) throw new Error('Invalid delivery details');
            if (!current() || requestToken !== detailToken || detail.hidden) return;
            offset = nextOffset;
            detail.innerHTML = result.deliveries.length ? `<ul class="vip-map-send-list">
              ${result.deliveries.map(send => `<li>
                <strong>${escape(dateLabel(send.sent_at))} · אימייל</strong>
                ${send.recipient_email ? `<span>נמען: <bdi>${escape(send.recipient_email)}</bdi></span>` : ''}
                ${send.subject ? `<span>נושא: ${escape(send.subject)}</span>` : ''}
                ${send.file_name ? `<span>קובץ שנשלח: ${escape(send.file_name)}</span>` : ''}
                ${Number(send.match_pct) > 0 ? `<span>התאמה: ${escape(send.match_pct)}%</span>` : ''}
                ${send.match_reason ? `<span>סיבת ההתאמה: ${escape(send.match_reason)}</span>` : ''}
              </li>`).join('')}</ul>` : '<p>אין פרטי שליחה זמינים.</p>';
            if (Number(pair.send_count) > pageSize) {
              const nav = document.createElement('div');
              nav.className = 'delivery-footer';
              for (const [label, destination, disabled] of [
                ['הקודם', offset - pageSize, offset === 0],
                ['הבא', offset + pageSize, offset + pageSize >= Number(pair.send_count)]
              ]) {
                const control = document.createElement('button');
                control.type = 'button'; control.textContent = label; control.disabled = disabled;
                control.onclick = () => page(destination);
                nav.append(control);
              }
              detail.append(nav);
            }
          } catch {
            if (!current() || requestToken !== detailToken || detail.hidden) return;
            detail.textContent = 'פרטי השליחה לא נטענו. ';
            const retry = document.createElement('button');
            retry.type = 'button'; retry.className = 'vip-map-open'; retry.textContent = 'נסה שוב';
            retry.onclick = () => page(nextOffset);
            detail.append(retry);
          }
        }
        button.onclick = () => {
          const opening = detail.hidden;
          detail.hidden = !opening;
          button.setAttribute('aria-expanded', String(opening));
          if (opening) page(0);
          else detailToken++;
        };
      }
    }

    return { count, load, renderSubscriber };
  }

  window.BSDVIPDeliveryMap = { create, sample };
})();

