(function () {
  'use strict';

  function showStatus(button, message) {
    const status = button.nextElementSibling;
    if (!status?.matches('[data-google-file-generator-status]')) return;
    status.textContent = message;
    status.hidden = !message;
  }

  function safeEndpoint() {
    const configured = window.BSD_CONFIG?.CONNECTED_DOCUMENTS_API_URL;
    if (!configured) throw new Error('מחולל קבצי גוגל עדיין בבדיקות. ההפקה תיפתח לאחר הפעלת השירות.');
    const endpoint = new URL(configured);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
      throw new Error('כתובת המחולל אינה תקינה');
    }
    return endpoint.origin;
  }

  async function callGenerator(origin, businessId, { method = 'GET', operation = '', body } = {}) {
    const { data, error } = await window.supabaseClient.auth.getSession();
    if (error || !data?.session?.access_token) throw new Error('נדרשת התחברות מחדש');
    const path = '/api/connect360/businesses/' + encodeURIComponent(businessId) + '/reports' + operation;
    const response = await fetch(new URL(path, origin), {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        Authorization: 'Bearer ' + data.session.access_token,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    if (response.status === 401) throw new Error('נדרשת התחברות מחדש');
    if (response.status === 403) throw new Error('אין הרשאה למחולל בכרטיס העסק הזה');
    if (!response.ok) throw new Error('מחולל קבצי גוגל עדיין אינו זמין בכרטיס העסק');
    return response.json();
  }

  function openGenerator(origin, selectedBusiness, button) {
    const businessId = selectedBusiness.id;
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'מחולל קבצי גוגל');
    Object.assign(dialog.style, { width: 'min(1150px, 96vw)', maxWidth: '96vw', padding: '10px' });
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn btn-ghost';
    close.textContent = 'סגור';
    close.addEventListener('click', () => dialog.close());
    const iframe = document.createElement('iframe');
    iframe.title = 'מחולל קבצי גוגל';
    iframe.referrerPolicy = 'no-referrer';
    Object.assign(iframe.style, { display: 'block', width: '100%', height: '78vh', border: 0 });
    const channel = new MessageChannel();
    let ready = false;
    channel.port1.onmessage = async ({ data }) => {
      if (!ready || !data || !Number.isSafeInteger(data.id)) return;
      try {
        let result;
        if (data.action === 'listBusinesses') {
          result = [selectedBusiness];
        } else if (data.action === 'listRuns') {
          result = await callGenerator(origin, businessId);
        } else if (data.action === 'enqueue' && data.payload && typeof data.payload === 'object') {
          const { requestId, types, formats, items } = data.payload;
          result = await callGenerator(origin, businessId, { method: 'POST', body: { requestId, types, formats, items } });
        } else {
          return;
        }
        channel.port1.postMessage({ id: data.id, result });
      } catch (error) {
        channel.port1.postMessage({ id: data.id, error: error.message });
      }
    };
    const timer = window.setTimeout(() => {
      if (ready || !dialog.open) return;
      dialog.close();
      showStatus(button, 'המסך לא השלים את החיבור למחולל');
    }, 12000);
    function connect(event) {
      if (event.origin !== origin || event.source !== iframe.contentWindow || event.data?.type !== 'bsd-generator-ready' || ready) return;
      ready = true;
      window.clearTimeout(timer);
      iframe.contentWindow.postMessage({ type: 'bsd-generator-connect' }, origin, [channel.port2]);
    }
    window.addEventListener('message', connect);
    dialog.addEventListener('close', () => {
      window.clearTimeout(timer);
      window.removeEventListener('message', connect);
      channel.port1.close();
      if (!ready) channel.port2.close();
      dialog.remove();
      button.focus();
    }, { once: true });
    const url = new URL('/report-center.html', origin);
    url.hash = new URLSearchParams({ parentOrigin: window.location.origin }).toString();
    iframe.src = url.href;
    dialog.append(close, iframe);
    document.body.append(dialog);
    dialog.showModal();
  }

  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-google-file-generator]');
    if (!button || button.disabled) return;
    button.disabled = true;
    showStatus(button, 'בודק את החיבור למחולל');
    try {
      const origin = safeEndpoint();
      const business = button.dataset.googleFileGenerator;
      const status = await callGenerator(origin, business, { operation: '/status' });
      if (!status.ready || status.business?.id !== business) throw new Error('מחולל קבצי גוגל עדיין אינו זמין בכרטיס העסק');
      showStatus(button, '');
      openGenerator(origin, status.business, button);
    } catch (error) {
      showStatus(button, error instanceof TypeError ? 'אין חיבור למחולל כרגע' : error.message);
    } finally {
      button.disabled = false;
    }
  });
})();
