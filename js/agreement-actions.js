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

  // 15.12.2026 (Baruch): one clear agreement light everywhere — green signed, orange sent, red none.
  function lightKind(status){ return status === 'יש הסכם חתום' ? 'signed' : (status === 'נשלח הסכם לחתימה' ? 'sent' : 'none'); }
  const LIGHT_TEXT = { signed:'הסכם חתום', sent:'נשלח, טרם נחתם', none:'אין הסכם' };
  // hasFile === false adds «חסר קובץ» on a signed record whose PDF was never saved.
  function light(status, hasFile){
    const k = lightKind(status);
    const missing = k === 'signed' && hasFile === false;
    return `<span class="agr-light agr-light-${k}"><i aria-hidden="true"></i>${LIGHT_TEXT[k]}${missing ? '<em>חסר קובץ</em>' : ''}</span>`;
  }
  function bigInner(status, o){
    const k = lightKind(status), d = o || {};
    const title = { signed:'יש הסכם חתום', sent:'ההסכם נשלח, עוד לא נחתם', none:'אין הסכם' }[k];
    const sub = k === 'signed'
      ? [d.date ? `נחתם ${fmt(d.date)}` : '', d.number ? `מס' ${d.number}` : '', d.hasFile === false ? 'קובץ ההסכם לא שמור במערכת' : ''].filter(Boolean).join(' · ')
      : (k === 'sent' ? 'ממתין לחתימת הלקוח' : 'עוד לא נשלח הסכם ללקוח');
    return `<i aria-hidden="true"></i><span><b>${title}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`;
  }
  // Big status bar at the top of the card.
  function statusBar(table, id, status, o){
    return `<div class="agr-note agr-big agr-light-${lightKind(status)}" data-agr-light="${table}:${id}">${bigInner(status, o)}</div>`;
  }
  // Update the open card in place after «שלח הסכם».
  function setStatus(table, id, status, o){
    document.querySelectorAll(`[data-agr-light="${table}:${id}"]`).forEach(el => {
      const k = lightKind(status);
      if (el.classList.contains('agr-light-' + k)) return;
      el.classList.remove('agr-light-signed', 'agr-light-sent', 'agr-light-none');
      el.classList.add('agr-light-' + k);
      el.innerHTML = bigInner(status, o);
    });
  }

  function sendFnName(table){ return table === 'businesses' ? 'sendAgreementForBiz' : 'sendAgreementFromCard'; }

  // Buttons row. status/pdfPath come from the record; canSend = canSendAgreement().
  function actionsRow(table, id, status, pdfPath, canSend, driveView=false){
    const signed = status === 'יש הסכם חתום';
    const has = !!pdfPath;
    const b = (label, js, cls, title) => `<button type="button" class="btn ${cls || 'btn-ghost'} agr-act" ${js ? `onclick="${js}"` : 'disabled'}${title ? ` title="${esc(title)}"` : ''}>${label}</button>`;
    const parts = [];
    let more = '';
    if (signed && driveView) parts.push(b('צפייה בהסכם החתום', `BSDSignedView.open('${table}','${id}',this)`, 'btn-primary'));
    if (has){
      if (!signed || !driveView) parts.push(b('👁 צפייה בהסכם', `BSDAgreements.view('${table}','${id}')`));
      parts.push(b('🖨 הדפסה', `BSDAgreements.print('${table}','${id}')`));
      parts.push(b('⬇ הורדה', `BSDAgreements.download('${table}','${id}')`));
    }
    if (canSend){
      parts.push(b(signed ? '📄 שלח שוב הסכם' : (status === 'נשלח הסכם לחתימה' ? '📄 שלח שוב לחתימה' : '📄 שלח הסכם'),
        `${sendFnName(table)}('${id}')`, 'btn-primary', signed ? 'שליחת הסכם חדש לחתימה. ההסכם הנוכחי נשמר כגרסה קודמת' : ''));
      parts.push(`<input type="file" id="agrManualUploadInput" accept="application/pdf" style="display:none;" onchange="handleManualAgreementFile(event,'${table}','${id}')">`);
      // Upload is only for an agreement signed on paper / outside the system. When a signed file
      // already exists it is tucked under «עוד», so it does not look as if something is missing.
      const up = (label) => b(label, 'triggerManualAgreementUpload()', '', 'להסכם שנחתם על נייר או מחוץ למערכת');
      if (signed && has) more = `<details class="agr-more"><summary>עוד</summary><div>${up('החלפה בקובץ חתום אחר')}<small>רק אם נחתם הסכם על נייר, מחוץ למערכת. ההסכם הנוכחי יישמר כגרסה קודמת.</small></div></details>`;
      else parts.push(up(signed ? '📎 צירוף ההסכם החתום' : '📎 נחתם על נייר?'));
    }
    parts.push(`<button type="button" class="btn btn-ghost agr-act agr-versions-toggle" data-agr-versions-toggle="${table}:${id}" hidden onclick="BSDAgreements.toggleVersions('${table}','${id}')">🗂 גרסאות קודמות</button>`);
    parts.push(more);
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
@media (max-width:600px){.agr-actions-row .agr-more{flex:1 1 100%}.agr-actions-row .agr-act{white-space:normal;line-height:1.25}}
.agr-light{display:inline-flex;align-items:center;gap:7px;padding:4px 12px 4px 10px;border-radius:999px;border:1.5px solid;font:800 .92rem/1.35 Arial,sans-serif;white-space:nowrap;direction:rtl}
.agr-light>i,.agr-big>i{flex:none;border-radius:50%;background:currentColor}
.agr-light>i{width:12px;height:12px}
.agr-light>em{font-style:normal;font-weight:700;border-inline-start:1.5px solid currentColor;padding-inline-start:7px;margin-inline-start:1px}
.agr-light-signed{background:#e2f6e8;border-color:#159447;color:#0a5c2b}.agr-light-signed>i{background:#12a34a;box-shadow:0 0 0 3px rgba(18,163,74,.25)}
.agr-light-sent{background:#fff0d3;border-color:#d98200;color:#6d3f00}.agr-light-sent>i{background:#f39200;box-shadow:0 0 0 3px rgba(243,146,0,.28)}
.agr-light-none{background:#fde8e6;border-color:#cf3a2b;color:#8c1d12}.agr-light-none>i{background:#dd3424;box-shadow:0 0 0 3px rgba(221,52,36,.22)}
.agr-note.agr-big,.biz-sticky-top .agr-note.agr-big{display:flex!important;flex-wrap:nowrap!important;align-items:center;gap:14px!important;padding:10px 14px!important;margin:0 0 8px!important;border:2px solid;border-radius:12px;text-align:right}
.agr-big>i{width:24px;height:24px}
.agr-big.agr-light-signed{color:#0a5c2b!important}.agr-big.agr-light-sent{color:#6d3f00!important}.agr-big.agr-light-none{color:#8c1d12!important}
.agr-big b{display:block;font-size:1.25rem;line-height:1.3}
.agr-big small{display:block;font-size:.92rem;font-weight:600;line-height:1.4}
.agr-more>summary{cursor:pointer;font-weight:700;color:#334155;padding:6px 10px;list-style:none;text-decoration:underline}
.agr-more>summary::-webkit-details-marker{display:none}
.agr-more>div{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:4px 0}
.agr-more small{font-size:.82rem;color:#4b5666;font-weight:500}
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
        setStatus(table, id, data.agreement_status);
      } catch (_) { /* the list refreshes on the next load anyway */ }
    };
    root.addEventListener('focus', onFocus);
  }

  root.BSDAgreements = { light, statusBar, setStatus, actionsRow, versionsBox, loadVersions, toggleVersions, view, print, download, openPath, printPath,
    markResend, watchReturn, archiveCurrentBeforeManualUpload, recordManualVersion, currentPath, versionPath };
})(window);
