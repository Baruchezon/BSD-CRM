(function () {
  'use strict';

  const status = section => section.querySelector('[data-connected-drive-status]');
  const files = section => section.querySelector('[data-connected-drive-files]');

  async function request(section, fileId) {
    const base = new URL(window.BSD_CONFIG.CONNECTED_DOCUMENTS_API_URL);
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
      throw new Error('כתובת החיבור לדרייב אינה תקינה');
    }
    const id = encodeURIComponent(section.dataset.connectedDriveBusiness);
    const route = `/api/connect360/businesses/${id}/documents`;
    const url = new URL(fileId ? `${route}/${encodeURIComponent(fileId)}` : route, base.origin);
    const { data, error } = await window.supabaseClient.auth.getSession();
    if (error || !data?.session?.access_token) throw new Error('נדרשת התחברות מחדש');

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${data.session.access_token}` },
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (response.status === 401) throw new Error('נדרשת התחברות מחדש');
    if (response.status === 403) throw new Error('אין הרשאה למסמכי העסק');
    if (!response.ok) throw new Error('לא ניתן לקרוא מסמכים מהדרייב כרגע');
    return response;
  }

  function renderDocuments(section, documents) {
    const list = document.createElement('ul');
    for (const file of documents) {
      const row = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = file.archived ? `${file.name} (ארכיון)` : file.name;
      const download = document.createElement('button');
      download.type = 'button';
      download.className = 'btn btn-ghost';
      download.textContent = 'הורדה';
      download.style.marginInlineStart = '8px';
      download.addEventListener('click', async () => {
        download.disabled = true;
        status(section).textContent = 'מכין את המסמך להורדה';
        try {
          const response = await request(section, file.id);
          const objectUrl = URL.createObjectURL(await response.blob());
          const link = document.createElement('a');
          link.href = objectUrl;
          link.download = file.name;
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
          status(section).textContent = '';
        } catch (error) {
          status(section).textContent = error instanceof TypeError ? 'החיבור לדרייב אינו זמין' : error.message;
        } finally {
          download.disabled = false;
        }
      });
      row.append(name, download);
      list.append(row);
    }
    files(section).replaceChildren(list);
  }

  document.addEventListener('click', async event => {
    const refresh = event.target.closest?.('[data-connected-drive-refresh]');
    const section = refresh?.closest('[data-connected-drive-business]');
    if (!section) return;
    refresh.disabled = true;
    status(section).textContent = 'קורא את תיק המכירה מגוגל דרייב';
    files(section).replaceChildren();
    try {
      const result = await (await request(section)).json();
      if (result.status === 'unlinked') status(section).textContent = 'טרם אומת שיוך לתיקייה בגוגל דרייב';
      else if (result.status === 'missing') status(section).textContent = 'תיק המכירה אינו זמין בתיקייה המקושרת';
      else if (!result.documents.length) status(section).textContent = 'אין קובצי PDF או Word בתיק המכירה';
      else {
        renderDocuments(section, result.documents);
        status(section).textContent = `נמצאו ${result.documents.length} מסמכים`;
      }
    } catch (error) {
      status(section).textContent = error instanceof TypeError ? 'החיבור לדרייב אינו זמין' : error.message;
    } finally {
      refresh.disabled = false;
    }
  });
})();
