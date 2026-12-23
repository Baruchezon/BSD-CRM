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
    if (!response.ok) {
      let payload = null;
      try { payload = await response.json(); } catch { /* old server response */ }
      if (payload?.code === 'DRIVE_AUTH_REQUIRED') throw new Error('נדרש חידוש הרשאת החיבור של המחולל לגוגל דרייב. זו תקלה מרכזית, לא בכרטיס העסק.');
      if (payload?.code === 'INVALID_REQUEST' && typeof payload.error === 'string') throw new Error(payload.error);
      if (payload?.code === 'DRIVE_UNAVAILABLE' || payload?.code === 'DRIVE_NOT_CONFIGURED') throw new Error('אין כרגע חיבור תקין לתיקיות BSD בגוגל דרייב. ההפקה לא התחילה.');
      if (response.status === 503) throw new Error('שרת מחולל קבצי גוגל לא הצליח להתחבר לדרייב או למערכת כרגע. נסה שוב.');
      if (response.status === 409) throw new Error('יש לאמת מחדש את שיוך תיקיית העסק בגוגל דרייב.');
      throw new Error('מחולל קבצי גוגל אינו זמין כרגע (קוד '+response.status+').');
    }
    return response.json();
  }

  // 10.12.2026 (ברוך): עסק בלי מחיצה בדרייב — מציעים שם (שם העסק), אפשר לתקן,
  // ובאנטר נפתחת מחיצה תחת «עסקים בטיפול» עם: דוחות, תיק מכירה, תמונות.
  async function callFolder(origin, businessId, { method = 'GET', body } = {}) {
    const { data, error } = await window.supabaseClient.auth.getSession();
    if (error || !data?.session?.access_token) throw new Error('נדרשת התחברות מחדש');
    const path = '/api/connect360/businesses/' + encodeURIComponent(businessId) + '/folder';
    const response = await fetch(new URL(path, origin), {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        Authorization: 'Bearer ' + data.session.access_token,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(45000),
    });
    let payload = null;
    try { payload = await response.json(); } catch { /* empty body */ }
    if (response.status === 401) throw new Error('נדרשת התחברות מחדש');
    if (!response.ok) throw new Error(payload?.error || 'לא ניתן לבדוק את מחיצת העסק כרגע');
    return payload || {};
  }

  function removeFolderForm(button) {
    button.parentElement?.querySelector('[data-google-folder-setup]')?.remove();
  }

  function showFolderForm(origin, businessId, button, suggestedName) {
    removeFolderForm(button);
    const status = button.nextElementSibling;
    const box = document.createElement('div');
    box.setAttribute('data-google-folder-setup', '');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'פתיחת מחיצה לבית העסק');
    Object.assign(box.style, {
      border: '2px solid #e08a00', background: '#fff7e6', borderRadius: '10px',
      padding: '12px', margin: '0 0 12px', maxWidth: '640px', boxSizing: 'border-box', width: '100%',
    });
    const title = document.createElement('div');
    title.textContent = 'לא קיימת מחיצה לבית העסק בגוגל דרייב';
    Object.assign(title.style, { fontWeight: '800', color: '#8a4b00', marginBottom: '6px', fontSize: '16px' });
    const hint = document.createElement('div');
    hint.textContent = 'זה השם שיינתן למחיצה. אפשר לתקן אותו, ואז ללחוץ אנטר. המחיצה תיפתח תחת «עסקים בטיפול», ובתוכה: דוחות, תיק מכירה, תמונות.';
    Object.assign(hint.style, { fontSize: '14px', color: '#333', marginBottom: '8px', lineHeight: '1.5' });
    const row = document.createElement('div');
    Object.assign(row.style, { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' });
    const input = document.createElement('input');
    input.type = 'text';
    input.value = suggestedName || '';
    input.setAttribute('aria-label', 'שם המחיצה');
    input.setAttribute('enterkeyhint', 'done');
    input.autocomplete = 'off';
    Object.assign(input.style, {
      flex: '1 1 260px', minWidth: '0', fontSize: '16px', padding: '10px', borderRadius: '8px',
      border: '1px solid #c9a24a', boxSizing: 'border-box',
    });
    const create = document.createElement('button');
    create.type = 'button';
    create.className = 'btn btn-primary';
    create.textContent = 'צור מחיצה';
    Object.assign(create.style, { background: '#0b7a5a', borderColor: '#0b7a5a' });
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn btn-ghost';
    cancel.textContent = 'ביטול';
    const message = document.createElement('div');
    message.setAttribute('role', 'status');
    message.setAttribute('aria-live', 'polite');
    Object.assign(message.style, { marginTop: '8px', fontSize: '14px', fontWeight: '700' });

    let busy = false;
    async function submit() {
      if (busy) return;
      const name = input.value.trim();
      if (!name) { message.style.color = '#b00020'; message.textContent = 'יש לכתוב שם למחיצה'; input.focus(); return; }
      busy = true;
      input.disabled = create.disabled = cancel.disabled = true;
      message.style.color = '#17365D';
      message.textContent = 'פותח את המחיצה בדרייב…';
      try {
        await callFolder(origin, businessId, { method: 'POST', body: { name } });
        message.style.color = '#0b7a5a';
        message.textContent = 'המחיצה נפתחה. פותח את המחולל…';
        document.querySelector('[data-connected-drive-business="' + CSS.escape(businessId) + '"] [data-connected-drive-refresh]')?.click();
        const ready = await callGenerator(origin, businessId, { operation: '/status' });
        if (!ready.ready || ready.business?.id !== businessId) throw new Error('המחיצה נפתחה, אבל המחולל עדיין לא זמין כרגע. נסה שוב בעוד דקה.');
        box.remove();
        showStatus(button, '');
        openGenerator(origin, ready.business, button);
      } catch (error) {
        message.style.color = '#b00020';
        message.textContent = error instanceof TypeError ? 'אין חיבור למחולל כרגע' : error.message;
        busy = false;
        input.disabled = create.disabled = cancel.disabled = false;
      }
    }
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); event.stopPropagation(); submit(); }
    });
    create.addEventListener('click', submit);
    cancel.addEventListener('click', () => { box.remove(); button.focus(); });
    row.append(input, create, cancel);
    box.append(title, hint, row, message);
    (status?.matches?.('[data-google-file-generator-status]') ? status : button).after(box);
    input.focus({ preventScroll: true });
    input.select();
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
        } else if (data.action === 'listDocuments') {
          // 10.12.2026: הקבצים האחרונים בתיק המכירה בדרייב, להצגה במסך הראשון של המחולל.
          if (!window.BsdDriveDocs) throw new Error('רשימת הקבצים אינה זמינה');
          const docs = await window.BsdDriveDocs.list(businessId, { force: true });
          result = (docs.documents || []).map(({ id, label, modifiedTime, docType }) => ({ id, label, modifiedTime, docType }));
        } else if (data.action === 'openDocument' && typeof data.payload?.id === 'string') {
          if (!window.BsdDriveDocs) throw new Error('פתיחת הקובץ אינה זמינה');
          void window.BsdDriveDocs.openViewer(businessId, data.payload.id);
          result = { opened: true };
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
      // אחרי סגירת המחולל — הריבועים בכרטיס מתעדכנים בקבצים האחרונים מהדרייב, בלי לזוז מהמקום.
      window.BsdDriveDocs?.invalidate(businessId);
      if (typeof window.sfLoadDriveDocs === 'function') window.sfLoadDriveDocs(businessId);
      document.querySelectorAll('[data-connected-drive-business="' + CSS.escape(businessId) + '"] [data-connected-drive-refresh]').forEach(el => el.click());
      button.focus({ preventScroll: true });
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
      removeFolderForm(button);
      let status = await callGenerator(origin, business, { operation: '/status' });
      if (!status.ready && status.reason !== 'worker_unavailable') {
        showStatus(button, 'בודק את מחיצת העסק בדרייב');
        const folder = await callFolder(origin, business);
        if (folder.status === 'needs_folder') {
          showStatus(button, '');
          showFolderForm(origin, business, button, folder.suggestedName);
          return;
        }
        status = await callGenerator(origin, business, { operation: '/status' });
      }
      if (!status.ready && status.reason === 'worker_unavailable') {
        showStatus(button,'מחיצת העסק אומתה. ממתין למנוע הפקת המסמכים…');
        for(let attempt=0;attempt<2&&!status.ready;attempt++){await new Promise(resolve=>setTimeout(resolve,1800));status=await callGenerator(origin,business,{operation:'/status'});}
        if(!status.ready)throw new Error('מחיצת העסק אומתה, אבל מנוע הפקת המסמכים אינו זמין כרגע. אפשר עדיין לצפות בתמונות ובקבצי הדרייב.');
      }
      if (!status.ready || status.business?.id !== business) throw new Error('לא ניתן לאמת את מחיצת העסק ואת מנוע ההפקה. נסה שוב.');
      showStatus(button, '');
      openGenerator(origin, status.business, button);
    } catch (error) {
      showStatus(button, error instanceof TypeError ? 'אין חיבור למחולל כרגע' : error.message);
    } finally {
      button.disabled = false;
    }
  });
})();

