/* BSD agreement actions (13.12.2026, Baruch)
   One shared row for the top of every business and buyer card:
   view / print / download the current signed agreement, «שלח הסכם» or «שלח שוב הסכם»,
   upload a signed agreement, and the list of earlier signed versions (table signed_agreements).
   Current agreement always stays at agreements/{table}/{id}.pdf; every signed version is also kept at
   agreements/{table}/{id}/v-{number}.pdf (saved by complete-signed-agreement or by a manual upload). */
(function(root){
  'use strict';
  const BUCKET = () => (root.BSD_CONFIG && root.BSD_CONFIG.STORAGE_BUCKET) || 'business-files';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = d => { try { return new Date(d).toLocaleDateString('he-IL', { timeZone:'Asia/Jerusalem' }); } catch(_) { return ''; } };
  const currentPath = (table, id) => `agreements/${table}/${id}.pdf`;
  const versionPath = (table, id, num) => `agreements/${table}/${id}/v-${String(num).replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
  const toast = msg => (typeof root.toast === 'function' ? root.toast(msg) : console.warn(msg));

  function sendFnName(table){ return table === 'businesses' ? 'sendAgreementForBiz' : 'sendAgreementFromCard'; }

  // Buttons row. status/pdfPath come from the record; canSend = canSendAgreement().
  function actionsRow(table, id, status, pdfPath, canSend){
    const signed = status === 'יש הסכם חתום';
    const has = !!pdfPath;
    const b = (label, js, cls, title) => `<button type="button" class="btn ${cls || 'btn-ghost'} agr-act" ${js ? `onclick="${js}"` : 'disabled'}${title ? ` title="${esc(title)}"` : ''}>${label}</button>`;
    const parts = [];
    if (has){
      parts.push(b('👁 צפייה', `BSDAgreements.view('${table}','${id}')`));
      parts.push(b('🖨 הדפסה', `BSDAgreements.print('${table}','${id}')`));
      parts.push(b('⬇ הורדה', `BSDAgreements.download('${table}','${id}')`));
    }
    if (canSend){
      parts.push(b(signed ? '📄 שלח שוב הסכם' : (status === 'נשלח הסכם לחתימה' ? '📄 שלח הסכם שוב לחתימה' : '📄 שלח הסכם'),
        `${sendFnName(table)}('${id}')`, 'btn-primary', signed ? 'שליחת הסכם חדש לחתימה. ההסכם הנוכחי נשמר כגרסה קודמת' : ''));
      parts.push(`<input type="file" id="agrManualUploadInput" accept="application/pdf" style="display:none;" onchange="handleManualAgreementFile(event,'${table}','${id}')">`);
      parts.push(b('📤 העלאת הסכם חתום', 'triggerManualAgreementUpload()'));
    }
    parts.push(`<button type="button" class="btn btn-ghost agr-act agr-versions-toggle" data-agr-versions-toggle="${table}:${id}" hidden onclick="BSDAgreements.toggleVersions('${table}','${id}')">🗂 גרסאות קודמות</button>`);
    parts.push('<span id="agrManualUploadStatus" class="agr-upload-status"></span>');
    return `<div class="agr-note agr-upload-row agr-actions-row" data-agr-row="${table}:${id}">${parts.join('')}</div>`;
  }

  function versionsBox(table, id){
    // filled by loadVersions(); stays empty/hidden when there is only one version
    return `<div class="agr-note agr-versions" data-agr-versions="${table}:${id}" hidden></div>`;
  }

  async function fetchVersions(table, id){
    const { data, error } = await root.supabaseClient.from('signed_agreements')
      .select('id,agreement_number,storage_path,signed_at,signer_name')
      .eq('table_name', table).eq('record_id', id).order('signed_at', { ascending:false });
    if (error) throw error;
    return data || [];
  }

  async function loadVersions(table, id){
    const box = document.querySelector(`[data-agr-versions="${table}:${id}"]`);
    const toggle = document.querySelector(`[data-agr-versions-toggle="${table}:${id}"]`);
    if (!box) return;
    let rows = [];
    try { rows = await fetchVersions(table, id); } catch(e){ return; }
    if (rows.length < 2){ box.hidden = true; if (toggle) toggle.hidden = true; return; }
    const n = rows.length;
    box.innerHTML = `<div class="agr-versions-title">הסכמים חתומים (${n})</div>` + rows.map((r, i) => {
      const p = esc(r.storage_path);
      return `<div class="agr-version"><b>גרסה ${n - i}${i === 0 ? ' (נוכחית)' : ''}</b>
        <span>· מס' ${esc(r.agreement_number)} · ${fmt(r.signed_at)}</span>
        <a href="javascript:void(0)" onclick="BSDAgreements.openPath('${p}')">צפייה</a>
        <a href="javascript:void(0)" onclick="BSDAgreements.printPath('${p}')">הדפסה</a>
        <a href="javascript:void(0)" onclick="BSDAgreements.openPath('${p}',true)">הורדה</a></div>`;
    }).join('');
    if (toggle){ toggle.hidden = false; toggle.textContent = `🗂 גרסאות קודמות (${n - 1})`; }
    box.hidden = true; // opened by the toggle
  }

  function toggleVersions(table, id){
    const box = document.querySelector(`[data-agr-versions="${table}:${id}"]`);
    if (box) box.hidden = !box.hidden;
  }

  function openPath(path, download){
    return root.bsdOpenPrivateFile({ bucket:BUCKET(), path, downloadName: download ? true : undefined, label:'ההסכם' });
  }
  const view = (table, id) => openPath(currentPath(table, id));
  const download = (table, id) => openPath(currentPath(table, id), true);

  async function printPath(path){
    const isTouch = matchMedia('(pointer: coarse)').matches;
    // Phones/tablets: open the PDF in its own tab; the phone's viewer has «הדפסה/שיתוף».
    const tab = isTouch ? root.open('about:blank', '_blank') : null;
    try {
      const { data, error } = await root.supabaseClient.storage.from(BUCKET()).createSignedUrl(path, 300);
      if (error || !data) throw error || new Error('no url');
      if (isTouch){ if (tab) tab.location.replace(data.signedUrl); else root.open(data.signedUrl, '_blank'); return; }
      const blob = await (await fetch(data.signedUrl)).blob();
      const url = URL.createObjectURL(new Blob([blob], { type:'application/pdf' }));
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0;';
      frame.src = url;
      frame.onload = () => {
        try { frame.contentWindow.focus(); frame.contentWindow.print(); }
        catch(_) { root.open(url, '_blank'); }
        setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 60000);
      };
      document.body.appendChild(frame);
    } catch(e){
      if (tab) tab.close();
      toast('לא ניתן לפתוח את ההסכם להדפסה');
    }
  }
  const print = (table, id) => printPath(currentPath(table, id));

  // «שלח שוב הסכם» on a signed record: lets the signing page save a new agreement number.
  async function markResend(table, id){
    const { error } = await root.supabaseClient.from(table)
      .update({ agreement_resend_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
  }

  // Manual upload over an existing signed PDF: keep the existing file as an earlier version first.
  async function archiveCurrentBeforeManualUpload(table, id, currentNumber){
    const cur = currentPath(table, id);
    const st = root.supabaseClient.storage.from(BUCKET());
    let rows = [];
    try { rows = await fetchVersions(table, id); } catch(_) { return; }
    const row = rows.find(r => r.storage_path === cur);
    if (!row) return;
    const dest = versionPath(table, id, row.agreement_number || currentNumber || ('prev-' + Date.now()));
    const { error } = await st.copy(cur, dest);
    if (error && !/exist/i.test(error.message || '')) throw error;
    await root.supabaseClient.from('signed_agreements').update({ storage_path: dest }).eq('id', row.id);
  }
  async function recordManualVersion(table, id, file){
    const num = 'ידני-' + new Date().toISOString().slice(0,16).replace(/[-:T]/g, '');
    const dest = versionPath(table, id, num);
    const st = root.supabaseClient.storage.from(BUCKET());
    const { error } = await st.copy(currentPath(table, id), dest);
    if (error && !/exist/i.test(error.message || '')) return;
    await root.supabaseClient.from('signed_agreements').insert({
      table_name: table, record_id: id, agreement_number: num, storage_path: dest,
      file_size: file && file.size || null, signed_at: new Date().toISOString(),
    });
  }

  // Styles shared by the business and buyer cards (both pages load this file).
  (function injectStyle(){
    if (document.getElementById('bsd-agreement-actions-css')) return;
    const st = document.createElement('style'); st.id = 'bsd-agreement-actions-css';
    st.textContent = `
.agr-actions-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:6px}
.agr-actions-row .agr-act{padding:6px 12px;font-size:.84rem;font-weight:700;min-height:36px;white-space:nowrap}
.agr-actions-row .agr-upload-status{font-size:.78rem;color:#665}
.agr-versions{margin-top:6px;padding:6px 8px;border:1px dashed #cfd6e2;border-radius:8px;background:#fafbfd;display:block!important}
.agr-versions[hidden],.agr-versions-toggle[hidden]{display:none!important}
.agr-versions-title{font-weight:800;color:#17365D;margin-bottom:4px;font-size:.85rem}
.agr-version{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;padding:3px 0;font-size:.84rem}
.agr-version a{color:#1a5fb4;font-weight:700;text-decoration:none}
@media (max-width:600px){.agr-actions-row .agr-act{flex:1 1 calc(50% - 6px);justify-content:center}}`;
    document.head.appendChild(st);
  })();

  // When Baruch comes back from the agreement window (sent or closed without sending), refresh only
  // that record's agreement status in the list and in the open card — he stays exactly where he was.
  function watchReturn(table, id, apply){
    const started = Date.now();
    const onFocus = async () => {
      if (Date.now() - started < 1500) return;
      root.removeEventListener('focus', onFocus);
      try {
        const cols = table === 'leads' ? 'agreement_status,agreement_sent' : 'agreement_status';
        const { data } = await root.supabaseClient.from(table).select(cols).eq('id', id).maybeSingle();
        if (!data || typeof apply !== 'function') return;
        if (!apply(data)) return; // page says nothing changed
        const label = typeof root.agreementShortLabel === 'function' ? root.agreementShortLabel(data.agreement_status || 'אין הסכם') : (data.agreement_status || 'אין הסכם');
        const icon = data.agreement_status === 'יש הסכם חתום' ? '✅' : (data.agreement_status === 'נשלח הסכם לחתימה' ? '📤' : '⭕');
        document.querySelectorAll('.agr-note:not(.agr-actions-row):not(.agr-versions)').forEach(n => {
          if (/סטטוס הסכם נוכחי/.test(n.textContent)) n.textContent = `${icon} סטטוס הסכם נוכחי: ${label}`;
        });
      } catch (_) { /* the list refreshes on the next load anyway */ }
    };
    root.addEventListener('focus', onFocus);
  }

  root.BSDAgreements = { actionsRow, versionsBox, loadVersions, toggleVersions, view, print, download, openPath, printPath,
    markResend, watchReturn, archiveCurrentBeforeManualUpload, recordManualVersion, currentPath, versionPath };
})(window);
