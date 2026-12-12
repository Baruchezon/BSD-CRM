(() => {
  const page = document.getElementById('distributionPage');
  const rowsElement = document.getElementById('distributionRows');
  const saveButton = document.getElementById('distributionSave');
  const reloadButton = document.getElementById('distributionReload');
  const search = document.getElementById('distributionSearch');
  const status = document.getElementById('distributionStatus');
  const businessSelect = document.getElementById('distributionBusiness');
  const showAllButton = document.getElementById('distributionShowAll');
  const empty = document.getElementById('distributionEmpty');
  const broadcast = typeof BroadcastChannel === 'function' ? new BroadcastChannel('bsd-business-distribution') : null;
  const rows = new Map();
  const embedded = new Map();
  const refreshVersions = new Map();
  let users = [];
  let adam = null;
  let busy = false;
  let needsRefresh = false;
  let lastLoaded = 0;
  let compact = false;
  let controlFacts = { portals:null, stats:null, reports:null, policies:null, runs:null };
  const individualPolicies = new Map();
  const operationLabels = {automation_enabled:'אוטומציה',portal_update:'עדכון שבועי',report_generate:'הפקת דוח',report_publish:'דוח לפורטל',report_email:'דוח במייל'};
  let controlHeader = null;

  const db = () => window.supabaseClient;
  const recordFields = [
    'id', 'internal_name', 'business_number', 'field', 'city', 'region', 'asking_price', 'status', 'agreement_status',
    'is_archived', 'listing_status', 'crm_stage', 'distribution_status', 'anon_card_active', 'anon_summary',
    'anon_display_name', 'anonymous_name', 'owner_name', 'owner_phone', 'owner_email', 'website', 'address',
    'public_listing_active', 'public_listing_use_generic_copy', 'updated_at', 'created_at', 'is_test'
  ].join(',');
  const labels = {
    agents: 'הפצה אנונימית לסוכנים מורשים', public: 'הפצה ציבורית באתר', anon: 'כרטיס אנונימי',
    selective: 'הרשאות אישיות לסוכנים', facebookRequest: 'בקשת פרסום בפייסבוק מאדם'
  };

  function notify(id){
    window.BSDSmartCard?.refresh().catch(() => {});
    if (broadcast) broadcast.postMessage(id);
    else { try { localStorage.setItem('bsd-distribution-change', JSON.stringify({ id, at: Date.now() })); } catch (_){} }
  }

  function unwrap(result){
    if (result.error) throw new Error(result.error.message);
    return result.data;
  }

  async function allPages(query){
    const result = [];
    for (let from = 0;; from += 200){
      const data = unwrap(await query().range(from, from + 199));
      result.push(...data);
      if (data.length < 200) return result;
    }
  }

  async function loadChannels(id){
    const result = await db().rpc('business_distribution_list', { p_business_id: id });
    return Object.fromEntries(unwrap(result).map(row => [row.channel, row.enabled === true]));
  }

  function makeRow(b, grants, channels, requested){
    const original = new Map(grants.map(grant => [grant.granted_to, grant]));
    return {
      b, channels, requested, original,
      draft: new Map([...original].map(([id, grant]) => [id, grant.access_level])),
      flags: {}, pending: new Map(), error: '',
      errorField: '', editor: false
    };
  }

  function current(row, key){
    const { b } = row;
    if (key === 'agents') return b.distribution_status === 'all_authorized';
    if (key === 'selective') return b.distribution_status === 'selective' || row.original.size > 0;
    if (key === 'public') return !!b.public_listing_active;
    if (key === 'anon') return !!b.anon_card_active;
    if (key === 'facebookRequest') return row.requested;
    return row.channels?.[key] === true;
  }

  function value(row, key){
    if (key === 'anon' && (row.flags.agents === true || row.flags.public === true)) return true;
    return row.flags[key] ?? current(row, key);
  }

  function dirty(row){
    return Object.keys(row.flags).length > 0 || distributionGrantChanges(row).length > 0 || row.pending.size > 0;
  }

  function setFlag(row, key, checked){
    if (checked === current(row, key)) delete row.flags[key];
    else row.flags[key] = checked;
  }

  function cardLink(row, tab = 'access'){
    return 'businesses.html?open=' + encodeURIComponent(row.b.id) + '&tab=' + tab;
  }

  function check(row, key, label, disabled = false){
    const editor = key === 'selective' ? ` aria-controls="distributionGrants_${esc(row.b.id)}" aria-expanded="${row.editor}"` : '';
    return `<label class="distribution-check"><input${editor} type="checkbox" data-flag="${key}" name="${key}" ${value(row, key) ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span>${esc(label)}</span></label>`;
  }

  function grantsEditor(row){
    const options = Object.entries(ACCESS_LEVEL_LABEL).map(([key, label]) => `<option value="${key}">${label}</option>`).join('');
    const names = new Map(users.map(user => [user.id, user.full_name || user.email]));
    const available = users.filter(user => !row.draft.has(user.id));
    return `<div class="distribution-editor" id="distributionGrants_${esc(row.b.id)}">
      <h4>בחירת סוכן ורמת גישה</h4>
      <p>בחר סוכן ואת הגישה שיקבל, לחץ על ״הוסף״ ואז על ״שמור שינויים״.</p>
      ${[...row.draft].map(([id, level]) => `<div class="distribution-grant">
        <label>${esc(names.get(id) || id)} <select data-grant-user="${esc(id)}">${options.replace('value="' + level + '"', 'value="' + level + '" selected')}</select></label>
        <button class="btn btn-ghost" type="button" data-remove-grant="${esc(id)}">הסר</button>
      </div>`).join('')}
      <div class="distribution-grant">
        <select data-new-user aria-label="בחר סוכן"><option value="">בחר סוכן</option>${available.map(user => `<option value="${esc(user.id)}">${esc(names.get(user.id))}</option>`).join('')}</select>
        <select data-new-level aria-label="בחר רמת גישה"><option value="">בחר רמת גישה</option>${options}</select>
        <button class="btn btn-ghost" type="button" data-add-grant>הוסף</button>
        ${row.draft.size ? '<button class="btn btn-ghost" type="button" data-clear-grants>הסר את כל ההרשאות האישיות</button>' : ''}
      </div></div>`;
  }

  // Central control center: reuse the existing card's mutation paths.
  // A configured channel is NOT evidence of publication or email delivery.
  const controlColumns = [
    ['name','שם העסק'],['agreement','הסכם חתום'],['facebook','פייסבוק'],['instagram','אינסטגרם'],
    ['public','אתר'],['vip','VIP'],['agents','כל הסוכנים'],['selective','גישה אישית'],
    ['anon','אנונימי'],['email_alerts','דיוור'],['whatsapp','וואטסאפ'],
    ['portal','פורטל פעיל'],...Object.entries(operationLabels),['portalUpdated','עדכון אחרון'],['report','דוח אחרון'],
    ['mail','מייל נשלח'],['sentDate','שליחה אחרונה'],['history','היסטוריה']
  ];
  function controlMark(value, label){
    const kind = value === true ? 'yes' : value === false ? 'no' : 'unknown';
    const title = label + ': ' + (value === true ? 'כן' : value === false ? 'לא' : 'לא אומת');
    return '<span class="control-mark '+kind+'" title="'+esc(title)+'" aria-label="'+esc(title)+'">'+(value === true ? '✓' : value === false ? '×' : '?')+'</span>';
  }
  function controlDate(value){
    if (!value) return '<span class="control-mark unknown" title="לא אומת">?</span>';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? controlMark(null,'תאריך') : esc(d.toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem',day:'2-digit',month:'2-digit',year:'2-digit'}));
  }
  async function readControlFacts(){
    const read = async (table, fields, order) => {
      try { return await allPages(() => db().from(table).select(fields).order(order)); }
      catch (_) { return null; }
    };
    const [portals,stats,reports,policies,runs] = await Promise.all([
      read('seller_portal_accounts','business_id,status','business_id'),
      read('seller_portal_weekly_stats','business_id,computed_at,window_start,window_end','business_id'),
      read('marketing_report_runs','id,business_id,period_from,period_to,pdf_status,portal_status,created_at,last_verified_at','id'),
      read('bsd_business_operation_policy','business_id,automation_enabled,portal_update,report_generate,report_publish,report_email,updated_at','business_id'),
      allPages(()=>db().from('bsd_business_operation_runs').select('business_id,period,action,state,drive_file_id,receipt_id,completed_at').order('business_id').order('period').order('action')).catch(()=>null)
    ]);
    const group = list => {
      if (!list) return null;
      const result = new Map();
      for (const item of list) {
        if (!result.has(item.business_id)) result.set(item.business_id,[]);
        result.get(item.business_id).push(item);
      }
      return result;
    };
    controlFacts = {portals:group(portals),stats:group(stats),reports:group(reports),policies:group(policies),runs:group(runs)};
    individualPolicies.clear();
  }
  function policyOf(id){
    if(individualPolicies.has(id))return individualPolicies.get(id);
    return controlFacts.policies ? controlFacts.policies.get(id)?.[0]||{} : null;
  }
  async function readIndividualPolicy(id){
    if(!['admin','manager'].includes(CURRENT_PROFILE.role))return;
    try{
      const result=await db().from('bsd_business_operation_policy').select('business_id,automation_enabled,portal_update,report_generate,report_publish,report_email,updated_at').eq('business_id',id).maybeSingle();
      individualPolicies.set(id,unwrap(result)||{});
    }catch(_){individualPolicies.set(id,null);}
  }
  function operationCheckbox(row,key,label){
    const p=policyOf(row.b.id);
    if(p===null||!['admin','manager'].includes(CURRENT_PROFILE.role))return controlMark(null,label+' לא זמין');
    const checked=p[key]===true;
    const disabled=row.b.is_archived||row.b.is_test!==false;
    return '<label class="control-check" title="'+esc(label)+'"><input type="checkbox" aria-label="'+esc(label)+'" data-operation="'+key+'" '+(checked?'checked ':'')+(disabled?'disabled ':'')+'><span aria-hidden="true">'+(checked?'✓':'×')+'</span></label>';
  }
  async function saveOperation(row,key,enabled){
    if(busy||!Object.hasOwn(operationLabels,key)||row.b.is_archived||row.b.is_test!==false||policyOf(row.b.id)===null||!['admin','manager'].includes(CURRENT_PROFILE.role)){render(row);return;}
    busy=true;rowsElement.inert=true;row.error='';
    try{
      const result=await db().rpc('bsd_set_business_operation_policy',{p_business_id:row.b.id,p_action:key,p_enabled:enabled});
      const returned=unwrap(result);
      const saved=Array.isArray(returned)?returned[0]:returned;
      if(saved?.business_id!==row.b.id||saved[key]!==enabled)throw Error('לא התקבל אישור שמירה');
      individualPolicies.set(row.b.id,saved);
      status.textContent='ההנחיה נשמרה';
      notify(row.b.id);
    }catch(error){row.error=error.message||'ההנחיה לא נשמרה';status.textContent='שמירת ההנחיה נכשלה';}
    finally{busy=false;rowsElement.inert=false;render(row);}
  }
  function sentReceipts(id,fileId){
    return (controlFacts.runs?.get(id)||[]).filter(r=>r.action==='report_email'&&['accepted','verified'].includes(r.state)&&r.receipt_id&&r.completed_at&&(!fileId||r.drive_file_id===fileId))
      .sort((a,b)=>String(b.completed_at).localeCompare(String(a.completed_at)));
  }
  function receiptMark(receipt){
    return receipt?controlMark(true,receipt.state==='verified'?'שליחה אומתה':'התקבל אצל ספק השליחה'):controlMark(null,'שליחה לא אומתה');
  }
  function reportHistory(id){
    return [...(controlFacts.reports?.get(id) || [])].sort((a,b)=>String(b.period_to||'').localeCompare(String(a.period_to||'')) || String(b.created_at||'').localeCompare(String(a.created_at||'')));
  }
  function compactCheck(row,key,label){
    const b = row.b;
    const disabled = b.is_archived || !['admin','manager'].includes(CURRENT_PROFILE.role) ||
      (DISTRIBUTION_CHANNELS.some(c=>c.key===key) && !row.channels) ||
      (key==='public' && !current(row,'public') && (b.listing_status!=='active' || Boolean(b.crm_stage))) ||
      (key==='anon' && (value(row,'public') || value(row,'agents')));
    if (DISTRIBUTION_CHANNELS.some(c=>c.key===key) && !row.channels) return controlMark(null,label);
    return '<label class="control-check'+(key in row.flags?' pending':'')+'" title="'+esc((key in row.flags?'טרם נשמר: ':'')+label+(key==='agents'?' (כל הסוכנים; גישה אישית מנוהלת בנפרד)':''))+'"><input type="checkbox" aria-label="'+esc(label)+'" data-flag="'+key+'" '+(value(row,key)?'checked ':'')+(disabled?'disabled ':'')+'><span aria-hidden="true">'+(value(row,key)?'✓':'×')+'</span></label>';
  }
  function renderCompactRow(row){
    const b=row.b, id=b.id;
    const portal=controlFacts.portals?.get(id);
    const active=portal?.some(p=>p.status==='active') ? true : portal?.length ? false : null;
    const stat=(controlFacts.stats?.get(id)||[]).sort((a,b)=>String(b.computed_at||'').localeCompare(String(a.computed_at||'')))[0];
    const report=reportHistory(id).find(r=>r.pdf_status==='stored');
    const sent=sentReceipts(id)[0];
    const cells=controlColumns.map(([key,label])=>{
      let contents;
      if(key==='name') contents='<a href="'+cardLink(row)+'" target="_blank" rel="noopener">'+esc(b.internal_name||'עסק ללא שם')+'</a>'+(b.is_archived?' <small>ארכיון</small>':'');
      else if(key==='agreement') contents=controlMark(b.agreement_status==null?null:b.agreement_status==='יש הסכם חתום',label);
      else if(key==='selective') contents='<a class="control-link" href="'+cardLink(row)+'" target="_blank" rel="noopener" title="ניהול הרשאות אישיות בכרטיס העסק">'+controlMark(current(row,key),label)+'</a>';
      else if(key==='portal') contents=controlMark(active,label);
      else if(key==='portalUpdated') contents=active===true?controlDate(stat?.computed_at):controlMark(null,'עדכון פורטל לא אומת');
      else if(key==='report') contents=controlDate(report?.period_to);
      else if(Object.hasOwn(operationLabels,key)) contents=operationCheckbox(row,key,label);
      else if(key==='mail') contents=receiptMark(sent);
      else if(key==='sentDate') contents=sent?controlDate(sent.completed_at):controlMark(null,'שליחה לא אומתה');
      else if(key==='history') contents='<button type="button" class="control-history" data-control-history aria-label="היסטוריה '+esc(b.internal_name||'')+'">↶</button>';
      else contents=compactCheck(row,key,label);
      return '<div role="cell" class="control-cell">'+contents+'</div>';
    }).join('');
    return '<article role="row" data-compact data-id="'+esc(id)+'" class="control-row'+(dirty(row)?' dirty':'')+'"'+(row.error?' title="'+esc(row.error)+'"':'')+'>'+cells+'</article>';
  }
  function renderCenterRow(row){return compact?renderCompactRow(row):renderRow(row);}
  async function loadOriginalAdvertisingReports(businessId){
    const base=new URL(window.BSD_CONFIG?.CONNECTED_DOCUMENTS_API_URL||'');
    if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw Error('החיבור לדרייב אינו תקין');
    const {data,error}=await db().auth.getSession();
    if(error||!data?.session?.access_token)throw Error('נדרשת התחברות מחדש');
    const response=await fetch(new URL('/api/connect360/businesses/'+encodeURIComponent(businessId)+'/advertising-reports',base.origin),{
      method:'GET',headers:{Authorization:'Bearer '+data.session.access_token},cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(30000)
    });
    if(!response.ok)throw Error('לא ניתן לאמת את מחיצת דוחות הפרסום');
    const result=await response.json();
    if(!['linked','unlinked','missing','ambiguous'].includes(result?.status)||!Array.isArray(result.documents))throw Error('תשובת דרייב לא תקינה');
    return result;
  }
  function originalReportRows(result,businessId){
    if(result.status!=='linked')return '<p>מחיצת דוחות הפרסום '+(result.status==='ambiguous'?'אינה חד משמעית':'לא נמצאה')+'.</p>';
    const documents=result.documents.filter(d=>typeof d.id==='string'&&/^[a-zA-Z0-9_-]{10,128}$/.test(d.id))
      .sort((a,b)=>String(b.modifiedTime||'').localeCompare(String(a.modifiedTime||'')));
    if(!documents.length)return '<p>אין דוחות במחיצה.</p>';
    return '<table><thead><tr><th>דוח מקורי</th><th>עודכן בדרייב</th><th>מייל נשלח</th></tr></thead><tbody>'+
      documents.map(d=>'<tr><td><a href="https://drive.google.com/open?id='+encodeURIComponent(d.id)+'" target="_blank" rel="noopener noreferrer">'+esc(d.name||'דוח פרסום')+'</a></td><td>'+controlDate(d.modifiedTime)+'</td><td>'+receiptMark(sentReceipts(businessId,d.id)[0])+' '+(sentReceipts(businessId,d.id)[0]?controlDate(sentReceipts(businessId,d.id)[0].completed_at):'')+'</td></tr>').join('')+'</tbody></table>';
  }
  function openControlHistory(row){
    const dialog=document.createElement('dialog');
    dialog.className='control-history-dialog';
    const records=reportHistory(row.b.id);
    dialog.innerHTML='<form method="dialog"><button class="btn btn-ghost" aria-label="סגור">×</button></form><h3>היסטוריה | '+esc(row.b.internal_name||'')+'</h3><div data-control-originals role="status">טוען דוחות מקוריים מהדרייב…</div><details><summary>אימות העלאה לפורטל</summary>'+
      (!controlFacts.reports?'<p>היסטוריית הדוחות לא זמינה.</p>':!records.length?'<p>אין דוחות מאומתים ברשומות הזמינות.</p>':
      '<table><thead><tr><th>תקופה עד</th><th>דוח נשמר</th><th>פורטל</th><th>מייל</th></tr></thead><tbody>'+
      records.map(r=>'<tr><td>'+controlDate(r.period_to)+'</td><td>'+controlMark(r.pdf_status==='stored'?true:null,'דוח נשמר')+'</td><td>'+controlMark(r.portal_status==='uploaded_verified'?true:null,'העלאה לפורטל')+'</td><td>'+controlMark(null,'שליחה לא אומתה')+'</td></tr>').join('')+'</tbody></table>')+
      '</details>';
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);dialog.showModal();
    const originals=dialog.querySelector('[data-control-originals]');
    loadOriginalAdvertisingReports(row.b.id).then(result=>{
      if(dialog.open)originals.innerHTML=originalReportRows(result,row.b.id);
    }).catch(()=>{if(dialog.open)originals.textContent='לא ניתן לקרוא את דוחות הפרסום מהדרייב כרגע.';});
  }
  async function openControlBuyers(){
    if(!['admin','manager'].includes(CURRENT_PROFILE.role))return;
    const dialog=document.createElement('dialog');
    dialog.className='control-history-dialog control-buyers-dialog';
    dialog.setAttribute('aria-label','מרכז שליטה לקונים');
    dialog.innerHTML='<form method="dialog"><button class="btn btn-ghost" aria-label="סגור">×</button></form><h3>מרכז שליטה לקונים</h3><input type="search" data-buyer-search placeholder="חיפוש קונה" aria-label="חיפוש קונה"><div data-buyer-content role="status">טוען…</div>';
    document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
    const host=dialog.querySelector('[data-buyer-content]');
    try {
      const buyers=await allPages(()=>db().from('leads').select('id,full_name,first_name,last_name,agreement_status,agreement_signed,created_at').eq('type','buyer').eq('is_archived',false).eq('is_test',false).order('created_at',{ascending:false}).order('id'));
      const matches=[];
      for(let i=0;i<buyers.length;i+=75){
        const ids=buyers.slice(i,i+75).map(b=>b.id);
        const records=await allPages(()=>db().from('matches').select('id,buyer_id,business_id,counterparty_type,material_type,material_sent_at,vip_email_sent_at').eq('counterparty_type','buyer').in('buyer_id',ids).order('id'));
        matches.push(...records);
      }
      if(!dialog.open)return;
      const data=buyers.map(b=>window.BSDControlBuyerSummary.summarizeBuyer(b,matches));
      const byId=new Map(data.map(b=>[b.id,b]));
      function draw(){
        const query=dialog.querySelector('[data-buyer-search]').value.trim().toLowerCase();
        host.innerHTML='<table><thead><tr><th>שם הקונה</th><th>הסכם חתום</th><th>VIP תועד</th><th>חומר תועד</th><th>שליחה אחרונה</th><th>היסטוריה</th></tr></thead><tbody>'+
        data.filter(b=>b.name.toLowerCase().includes(query)).map(b=>'<tr><td><a href="leads.html?open='+encodeURIComponent(b.id)+'" target="_blank" rel="noopener">'+esc(b.name)+'</a></td><td>'+controlMark(b.agreement,'הסכם חתום')+'</td><td>'+controlMark(b.vip?true:null,'תיעוד VIP')+'</td><td>'+controlMark(b.material?true:null,'תיעוד חומר')+'</td><td>'+controlDate(b.last)+'</td><td><button type="button" class="control-history" data-buyer-history="'+esc(b.id)+'" aria-label="היסטוריה '+esc(b.name)+'">↶</button></td></tr>').join('')+'</tbody></table>';
      }
      dialog.querySelector('[data-buyer-search]').addEventListener('input',draw);
      host.addEventListener('click',e=>{
        const button=e.target.closest('[data-buyer-history]');
        const buyer=button&&byId.get(button.dataset.buyerHistory);
        if(!buyer)return;
        const history=document.createElement('dialog');
        history.className='control-history-dialog';
        history.innerHTML='<form method="dialog"><button class="btn btn-ghost">סגור</button></form><h3>היסטוריה | '+esc(buyer.name)+'</h3>'+
        (buyer.history.length?'<table><thead><tr><th>פעולה</th><th>עסק</th><th>תאריך</th></tr></thead><tbody>'+buyer.history.map(item=>'<tr><td>'+esc(item.kind)+'</td><td><a href="businesses.html?open='+encodeURIComponent(item.businessId||'')+'" target="_blank" rel="noopener">'+esc(rows.get(item.businessId)?.b.internal_name||'כרטיס עסק')+'</a></td><td>'+controlDate(item.date)+'</td></tr>').join('')+'</tbody></table>':'<p>אין תיעוד זמין של שליחות.</p>');
        history.addEventListener('close',()=>history.remove(),{once:true});document.body.append(history);history.showModal();
      });
      draw();
    }catch(error){if(dialog.open)host.textContent='לא ניתן לקרוא את נתוני הקונים כרגע.';}
  }
  function installCompactView(){
    compact=true;
    const wrapper=document.createElement('div');
    wrapper.className='control-table-scroll';
    wrapper.setAttribute('role','table');
    wrapper.setAttribute('aria-label','מרכז שליטה והפצה');
    controlHeader=document.createElement('div');
    controlHeader.className='control-row control-head';
    controlHeader.setAttribute('role','row');
    controlHeader.innerHTML=controlColumns.map(([,label])=>'<div role="columnheader" class="control-cell">'+esc(label)+'</div>').join('');
    rowsElement.parentNode.insertBefore(wrapper,rowsElement);
    wrapper.append(controlHeader,rowsElement);
    rowsElement.setAttribute('role','rowgroup');
    const button=document.createElement('button');
    button.type='button';button.className='btn btn-ghost';button.textContent='תצוגה מפורטת';
    const help=page.querySelector('.distribution-help');
    if(help)help.hidden=true;
    page.querySelector('.distribution-title h2').textContent='מרכז שליטה ובקרה';
    button.addEventListener('click',()=>{
      if(busy)return;
      compact=!compact;
      controlHeader.hidden=!compact;
      wrapper.classList.toggle('control-table-scroll',compact);
      wrapper.setAttribute('role',compact?'table':'presentation');
      rowsElement.setAttribute('role',compact?'rowgroup':'presentation');
      if(help)help.hidden=compact;
      button.textContent=compact?'תצוגה מפורטת':'טבלה מרכזית';
      render();
    });
    page.querySelector('.distribution-actions').append(button);
    if(['admin','manager'].includes(CURRENT_PROFILE.role)){
      const buyersButton=document.createElement('button');
      buyersButton.type='button';buyersButton.className='btn btn-ghost';buyersButton.textContent='קונים';
      buyersButton.addEventListener('click',()=>void openControlBuyers());
      page.querySelector('.distribution-actions').append(buyersButton);
    }
  }

  function renderRow(row){
    const { b } = row;
    const readOnly = b.is_archived;
    const shown = dirty(row);
    return `<article class="distribution-row${shown ? ' dirty' : ''}" data-id="${esc(b.id)}" aria-label="${esc(b.internal_name || 'עסק')}">
      <div class="distribution-business">
        <h3><a href="${cardLink(row)}" target="_blank" rel="noopener">${esc(b.internal_name || 'עסק ללא שם')}</a></h3>
        <p class="business-meta">${[b.business_number, b.field, b.city || b.region, b.asking_price != null ? fmtMoney(b.asking_price) : '', b.status].filter(Boolean).map(esc).join(' · ')}</p>
        <p>${b.agreement_status === 'נשלח הסכם לחתימה' ? 'נשלח הסכם לחתימה' : agreementListBadge(b.agreement_status)}${readOnly ? ' · בארכיון' : ''}</p>
      </div>
      <div class="distribution-flow" aria-hidden="true"><svg viewBox="0 0 64 160" preserveAspectRatio="none"><path d="M64 80H38M38 24V136M38 24H5M38 80H5M38 136H5M11 18L5 24L11 30M11 74L5 80L11 86M11 130L5 136L11 142"/></svg></div>
      <div class="distribution-destinations">
        <div class="distribution-groups">
          <section class="distribution-group" aria-label="סוכנים והרשאות">
            <h4>סוכנים והרשאות</h4>
            <div class="distribution-options">
              ${check(row, 'agents', labels.agents, readOnly)}
              ${check(row, 'selective', labels.selective, readOnly)}
              ${value(row, 'selective') || row.draft.size ? `<button class="btn btn-ghost" type="button" data-edit-grants aria-expanded="${row.editor}" ${readOnly ? 'disabled' : ''}>${row.draft.size ? row.draft.size + ' הרשאות' : 'בחירת סוכן'}</button>` : ''}
            </div>
            ${row.editor ? grantsEditor(row) : ''}
          </section>
          <section class="distribution-group" aria-label="פרסום וערוצים">
            <h4>פרסום וערוצים</h4>
            <div class="distribution-options">
              ${check(row, 'public', labels.public, readOnly || (!current(row, 'public') && (b.listing_status !== 'active' || Boolean(b.crm_stage))))}
              ${check(row, 'anon', labels.anon, readOnly || value(row, 'public') || value(row, 'agents'))}
              ${DISTRIBUTION_CHANNELS.filter(channel => ['facebook', 'instagram', 'vip'].includes(channel.key)).map(channel => check(row, channel.key, channel.label, readOnly || !row.channels)).join('')}
              ${CURRENT_PROFILE.role === 'admin' && (adam || row.requested) ? check(row, 'facebookRequest', labels.facebookRequest, readOnly || row.requested) : ''}
            </div>
          </section>
          <section class="distribution-group" aria-label="קשר ופורטל">
            <h4>קשר ופורטל</h4>
            <div class="distribution-options">
              ${DISTRIBUTION_CHANNELS.filter(channel => !['facebook', 'instagram', 'vip'].includes(channel.key)).map(channel => check(row, channel.key, channel.label, readOnly || !row.channels)).join('')}
              <button class="btn btn-ghost distribution-portal" type="button" data-open-portal>פורטל בעלי עסקים</button>
            </div>
          </section>
          <section class="distribution-group" aria-label="הנחיות שבועיות"><h4>הנחיות שבועיות</h4><div class="distribution-options">${Object.entries(operationLabels).map(([key,label])=>'<div>'+esc(label)+' '+operationCheckbox(row,key,label)+'</div>').join('')}</div></section>
        </div>
        ${row.flags.public === true ? `<p>הפרסום ישתמש במלל האנונימי השמור. אפשר להוסיף תמונה ב<a href="${cardLink(row)}" target="_blank" rel="noopener">כרטיס העסק</a>.</p>` : ''}
        ${!row.channels ? '<p class="distribution-error">טעינת ערוצי ההפצה נכשלה. אפשר לנסות שוב בלחיצה על רענן.</p>' : ''}
        ${row.error ? '<p class="distribution-error">' + esc(row.error) + '</p>' : ''}
      </div>
    </article>`;
  }

  function updateToolbar(){
    const changed = [...rows.values()].filter(dirty).length;
    saveButton.disabled = busy || !changed;
    reloadButton.disabled = busy;
    saveButton.textContent = changed ? 'שמור שינויים (' + changed + ')' : 'שמור שינויים';
  }

  function filter(){
    const term = search.value.trim().toLocaleLowerCase('he');
    let visible = 0;
    for (const element of rowsElement.children){
      const b = rows.get(element.dataset.id).b;
      const content = [b.internal_name, b.business_number, b.field, b.city, b.region].filter(Boolean).join(' ').toLocaleLowerCase('he');
      element.hidden = (Boolean(businessSelect.value) && b.id !== businessSelect.value) || !content.includes(term);
      if (!element.hidden) visible++;
    }
    document.getElementById('distributionCount').textContent = visible + ' מתוך ' + rows.size + ' עסקים';
    empty.hidden = visible !== 0 || busy;
  }

  function render(row){
    if (row){
      const element = rowsElement.querySelector('[data-id="' + CSS.escape(row.b.id) + '"]');
      if (element) element.outerHTML = renderCenterRow(row);
    } else {
      rowsElement.innerHTML = [...rows.values()].map(renderCenterRow).join('');
    }
    for (const [id, host] of embedded) {
      if (!host.isConnected) { embedded.delete(id); continue; }
      const item = rows.get(id);
      if (!item || (row && row.b.id !== id)) continue;
      host.innerHTML = '<div class="smart-actions"><button type="button" class="btn btn-primary" data-embedded-save '+(busy || !dirty(item) ? 'disabled' : '')+'>שמור שינויים בהפצה</button><button type="button" class="btn btn-ghost" data-embedded-reload>רענן</button></div>' + renderRow(item).replaceAll('distributionGrants_', 'smartDistributionGrants_');
    }
    filter();
    updateToolbar();
  }

  async function load(){
    busy = true;
    rowsElement.inert = true;
    updateToolbar();
    status.textContent = 'טוען הגדרות הפצה…';
    refreshDistributionDeliveryStatus(null, 'distributionDeliveryStatus');
    try {
      const [businesses, grants, staff, requests] = await Promise.all([
        allPages(() => db().from('businesses').select(recordFields).order('id')),
        allPages(() => db().from('business_access_grants').select('id,business_id,granted_to,access_level').eq('active', true).order('id')),
        db().rpc('get_active_users_basic').then(unwrap),
        CURRENT_PROFILE.role === 'admin' ? allPages(() => facebookRequestsQuery().order('id')) : []
      ]);
      users = staff || [];
      const candidates = users.filter(user => /^(אדם|adam)(?:\s|$)/i.test((user.full_name || '').trim()));
      adam = candidates.length === 1 ? candidates[0] : null;
      const grantsByBusiness = new Map();
      grants.forEach(grant => {
        if (!grantsByBusiness.has(grant.business_id)) grantsByBusiness.set(grant.business_id, []);
        grantsByBusiness.get(grant.business_id).push(grant);
      });
      const requested = new Set(requests.map(task => task.related_id));
      businesses.sort((a, b) => Number(Boolean(a.is_archived)) - Number(Boolean(b.is_archived)) || String(b.created_at||'').localeCompare(String(a.created_at||'')) || String(a.id).localeCompare(String(b.id)));
      const channels = new Map();
      for (let i = 0; i < businesses.length; i += 12){
        await Promise.all(businesses.slice(i, i + 12).map(async b => {
          channels.set(b.id, await loadChannels(b.id).catch(() => null));
        }));
      }
      await readControlFacts();
      rows.clear();
      lastLoaded = Date.now();
      businesses.forEach(b => rows.set(b.id, makeRow(b, grantsByBusiness.get(b.id) || [], channels.get(b.id), requested.has(b.id))));
      const selected = businessSelect.value;
      businessSelect.innerHTML = '<option value="">כל העסקים</option>' + businesses.map(b => `<option value="${esc(b.id)}">${esc(b.internal_name || 'עסק ללא שם')}${b.business_number ? ' · ' + esc(b.business_number) : ''}</option>`).join('');
      businessSelect.value = rows.has(selected) ? selected : '';
      status.textContent = rows.size ? '' : 'אין עסקים להצגה.';
      render();
    } catch (error){
      status.textContent = 'טעינת ההפצה נכשלה. אפשר לנסות שוב בלחיצה על רענן.';
      console.error('Business distribution load:', error);
    } finally {
      busy = false;
      rowsElement.inert = false;
      filter();
      updateToolbar();
    }
  }

  function businessPatch(row, fresh){
    const patch = {};
    if ('agents' in row.flags || 'selective' in row.flags){
      const agents = row.flags.agents ?? (fresh.distribution_status === 'all_authorized');
      const selective = row.flags.selective ?? (row.draft.size > 0 || fresh.distribution_status === 'selective');
      patch.distribution_status = agents ? 'all_authorized' : selective ? 'selective' : 'not_distributed';
    }
    if (row.flags.public === false) patch.public_listing_active = false;
    if ('anon' in row.flags) patch.anon_card_active = row.flags.anon;
    if (row.flags.agents === true || row.flags.anon === true){
      const pairs = [['שם תצוגה אנונימי', fresh.anon_display_name], ['תקציר אנונימי', fresh.anon_summary]];
      if (!pairs.some(([, text]) => text?.trim()) || bsdAnonIdentifierLeaks(pairs, fresh).length){
        throw new Error('יש לוודא שבכרטיס העסק שמור תקציר אנונימי או שם תצוגה אנונימי תקין.');
      }
      patch.anon_card_active = true;
    }
    if (patch.anon_card_active === false && (patch.public_listing_active ?? fresh.public_listing_active)){
      throw new Error('כדי לבטל את הכרטיס האנונימי יש לבטל גם את הפרסום באתר.');
    }
    return Object.fromEntries(Object.entries(patch).filter(([key, val]) => fresh[key] !== val));
  }

  async function freshBusiness(id){
    return unwrap(await db().from('businesses').select(recordFields).eq('id', id).single());
  }

  async function freshGrants(id){
    return unwrap(await db().from('business_access_grants').select('id,granted_to,access_level').eq('business_id', id).eq('active', true));
  }

  async function saveRow(row){
    const id = row.b.id;
    const fresh = await freshBusiness(id);
    if (fresh.is_archived) throw new Error('העסק הועבר לארכיון.');
    // 01.12.2026 (ברוך): סימוני הערוצים (פייסבוק, אינסטגרם, VIP, דיוור, וואטסאפ) נשמרים ראשונים,
    // באותה פונקציה שהכרטיס משתמש בה, כדי ששגיאה בחלק אחר של השורה (תקציר אנונימי, הרשאות,
    // פרסום באתר) לא תשאיר את הסימון רק במסך ההפצה ולא בכרטיס העסק.
    for (const { key } of DISTRIBUTION_CHANNELS){
      if (!(key in row.flags)) continue;
      const result = await db().rpc('business_distribution_set', {
        p_business_id: id, p_channel: key, p_enabled: row.flags[key], p_actor: distributionActor()
      });
      if (result.error) throw new Error(distributionChannelError(result.error));
      row.channels[key] = result.data.enabled === true;
      delete row.flags[key];
      notify(id);
    }
    if (row.flags.facebookRequest && !adam) throw new Error('לא נמצא משתמש CRM פעיל בשם אדם.');
    const activatePublicListing = row.flags.public === true && !fresh.public_listing_active;
    const patch = businessPatch(row, fresh);
    const grantChanges = distributionGrantChanges(row);
    if (grantChanges.length){
      const savedGrants = new Map((await freshGrants(id)).map(grant => [grant.granted_to, grant]));
      for (const change of grantChanges){
        const saved = savedGrants.get(change.user);
        if (saved?.id !== change.previous?.id || saved?.access_level !== change.previous?.access_level){
          if (saved?.access_level !== change.level){
            throw new Error('אחת מהרשאות הסוכנים השתנתה בכרטיס העסק. יש לרענן לפני עריכתה.');
          }
          if (saved) row.original.set(change.user, saved);
          else row.original.delete(change.user);
        }
      }
    }
    if (Object.keys(patch).length){
      let update = db().from('businesses').update(patch).eq('id', id).eq('is_archived', false);
      update = fresh.updated_at == null ? update.is('updated_at', null) : update.eq('updated_at', fresh.updated_at);
      const saved = unwrap(await update.select(recordFields).maybeSingle());
      if (!saved) throw new Error('כרטיס העסק השתנה בזמן השמירה. אפשר לשמור שוב מול המצב העדכני.');
      if (saved.distribution_status !== fresh.distribution_status){
        bsdLogActivity('set_distribution_mode', 'businesses', id, { mode: saved.distribution_status });
      }
      queuePortalDistributionNotice(row.pending, fresh, saved, []);
      row.b = saved;
      notify(id);
    } else {
      row.b = fresh;
    }
    delete row.flags.agents;
    delete row.flags.selective;
    delete row.flags.anon;
    if (row.flags.public === false) delete row.flags.public;
    if (activatePublicListing){
      const result = await bsdPublishBusinessContent(id, { action: 'activate' });
      const before = row.b;
      row.b = { ...row.b, public_listing_active: true, anon_card_active: result.anon_card_active,
        public_listing_use_generic_copy: result.generic_copy };
      queuePortalDistributionNotice(row.pending, before, row.b, []);
      notify(id);
    }
    delete row.flags.public;

    const changes = distributionGrantChanges(row);
    if (changes.length){
      queuePortalDistributionNotice(row.pending, row.b, row.b, changes);
      await saveBusinessGrantChanges(id, row, changes);
      notify(id);
    }
    const facebook = row.flags.facebookRequest && adam
      ? { checked: true, disabled: false, dataset: { assignee: adam.id } } : null;
    await sendBusinessDistributionNotices(id, fresh.internal_name || 'עסק', facebook, row.pending);
    if (facebook){
      row.requested = true;
      delete row.flags.facebookRequest;
      notify(id);
    }

  }

  async function save(onlyRows){
    const selected = (Array.isArray(onlyRows) ? onlyRows : [...rows.values()]).filter(dirty);
    if (busy || !selected.length) return;
    busy = true;
    rowsElement.inert = true;
    updateToolbar();
    let complete = 0;
    for (const [index, row] of selected.entries()){
      status.textContent = 'שומר ' + (index + 1) + ' מתוך ' + selected.length + ' עסקים…';
      row.error = '';
      try {
        await saveRow(row);
        complete++;
      } catch (error){
        row.error = error.message || 'השמירה נכשלה. אפשר לנסות שוב.';
      }
      render(row);
    }
    busy = false;
    rowsElement.inert = false;
    updateToolbar();
    const remaining = selected.length - complete;
    status.textContent = complete + ' עסקים נשמרו במלואם.' + (remaining ? ' ב־' + remaining + ' עסקים נשארו שינויים. פירוט מופיע בכל שורה.' : '');
    refreshDistributionDeliveryStatus(null, 'distributionDeliveryStatus');
    if (needsRefresh && !remaining) refresh();
  }

  function rowFor(element){
    return rows.get(element.closest('[data-id]')?.dataset.id);
  }

  function onChange(event){
    const input = event.target;
    const row = rowFor(input);
    if (!row || busy) return;
    if(input.dataset.operation){void saveOperation(row,input.dataset.operation,input.checked);return;}
    const key = input.dataset.flag;
    if (compact && input.closest('[data-compact]') && dirty(row)) { render(row); return; }
    if (key){
      if (key === 'selective'){
        row.editor = input.checked;
        if (!input.checked) row.draft.clear();
      }
      setFlag(row, key, input.checked);
      if (input.checked && (key === 'public' || key === 'agents')) delete row.flags.anon;
      row.error = '';
      render(row);
      if (compact && input.closest('[data-compact]')) { void save([row]); return; }
      if (key === 'selective' && input.checked) focusGrants(row);
      else rowsElement.querySelector('[data-id="' + CSS.escape(row.b.id) + '"] [data-flag="' + key + '"]')?.focus({ preventScroll: true });
    } else if (input.dataset.grantUser){
      row.draft.set(input.dataset.grantUser, input.value);
      input.closest('.distribution-row').classList.toggle('dirty', dirty(row));
      updateToolbar();
    }
  }

  function focusGrants(row){
    const editor = embedded.get(row.b.id)?.isConnected
      ? embedded.get(row.b.id).querySelector('.distribution-editor')
      : document.getElementById('distributionGrants_' + row.b.id);
    editor?.querySelector('[data-new-user]')?.focus({ preventScroll: true });
    editor?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function openPortal(row){
    if (document.getElementById('sellerPortalCard')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'distribution-portal-dialog';
    dialog.innerHTML = `<form method="dialog"><button class="btn btn-ghost">סגור</button></form>
      <p>הגדרות הפורטל נשמרות מתוך החלון הזה.</p>${BSDSellerPortal.markup(row.b)}`;
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
    BSDSellerPortal.mount(row.b);
  }

  function onAction(event){
    const button = event.target.closest('button');
    const row = button && rowFor(button);
    if (!row || busy) return;
    if (button.hasAttribute('data-control-history')) { openControlHistory(row); return; }
    if (button.hasAttribute('data-open-portal')){ openPortal(row); return; }
    if (button.hasAttribute('data-edit-grants')) row.editor = !row.editor;
    else if (button.hasAttribute('data-clear-grants')) row.draft.clear();
    else if (button.dataset.removeGrant) row.draft.delete(button.dataset.removeGrant);
    else if (button.hasAttribute('data-add-grant')){
      const area = button.closest('.distribution-editor');
      const user = area.querySelector('[data-new-user]').value;
      const level = area.querySelector('[data-new-level]').value;
      if (!user || !level){
        row.error = 'בחר סוכן ורמת גישה.';
        render(row);
        return;
      }
      row.draft.set(user, level);
    } else return;
    row.error = '';
    render(row);
    if (row.editor) focusGrants(row);
  }

  function refresh(){
    if (busy){ needsRefresh = true; return; }
    needsRefresh = false;
    if ([...rows.values()].some(dirty)){
      Promise.all([...rows.keys()].map(refreshRow));
    } else load();
  }

  function mergeFreshRow(row, b, grants, channels, requested){
    const touched = new Set(distributionGrantChanges(row).map(change => change.user));
    const saved = new Map(grants.map(grant => [grant.granted_to, grant]));
    for (const id of new Set([...row.original.keys(), ...saved.keys()])){
      if (touched.has(id)) continue;
      if (saved.has(id)){
        row.original.set(id, saved.get(id));
        row.draft.set(id, saved.get(id).access_level);
      } else {
        row.original.delete(id);
        row.draft.delete(id);
      }
    }
    row.b = b;
    row.channels = channels;
    row.requested = requested;
  }

  async function refreshRow(id){
    if (busy || !rows.has(id)){
      needsRefresh = true;
      return;
    }
    const previous = rows.get(id);
    const version = (refreshVersions.get(id) || 0) + 1;
    refreshVersions.set(id, version);
    try {
      const [b, grants, channels, tasks] = await Promise.all([
        freshBusiness(id), freshGrants(id), loadChannels(id),
        CURRENT_PROFILE.role === 'admin' ? facebookRequestsQuery().eq('related_id', id).limit(1).then(unwrap) : []
      ]);
      await readIndividualPolicy(id);
      if (refreshVersions.get(id) !== version) return;
      if (busy || rows.get(id) !== previous){
        needsRefresh = true;
        return;
      }
      if (dirty(previous)){
        mergeFreshRow(previous, b, grants, channels, tasks.length > 0);
        for (const key of Object.keys(previous.flags)){
          if (previous.flags[key] === current(previous, key)) delete previous.flags[key];
        }
        render(previous);
        return;
      }
      const row = makeRow(b, grants, channels, tasks.length > 0);
      row.editor = previous.editor;
      rows.set(id, row);
      render(row);
    } catch (error){
      needsRefresh = true;
      console.warn('Business distribution refresh:', error);
    }
  }

  async function receiveChange(id){
    if (embedded.get(id)?.isConnected) await refreshRow(id);
    if (!page.hidden){
      refreshRow(id);
      return;
    }
    const form = document.getElementById('bizForm');
    if (form?.dataset.bizId !== id) return;
    await bsdRevalidateOpenBizForm(id);
    const box = document.getElementById('bizAccessGrantsList');
    if (box && !distributionGrantChanges(box.distributionGrants).length && !form.dataset.distributionEdited){
      loadBizAccessGrants(id);
    }
    if (!document.querySelector('#bizChannelChecks .busy')) loadBizChannelChecks({ id });
    if (!document.getElementById('bizFacebook')?.checked) loadFacebookRequest(id);
    refreshDistributionDeliveryStatus(id, 'bizDistributionDeliveryStatus');
  }
  broadcast?.addEventListener('message', ({ data: id }) => receiveChange(id));

  // 01.12.2026 (ברוך): כרטיס עסק פתוח מתעדכן אוטומטית גם כשהסימון נעשה במסך ההפצה
  // במכשיר או בדפדפן אחר (BroadcastChannel עובד רק בתוך אותו דפדפן): בחזרה ללשונית ובכל 45 שניות.
  let cardSyncAt = 0;
  function syncOpenCard(force){
    if (!page || !page.hidden || document.hidden) return;
    const id = document.getElementById('bizForm')?.dataset.bizId;
    if (!id) return;
    const gap = Date.now() - cardSyncAt;
    if (gap < (force ? 3000 : 40000)) return;
    cardSyncAt = Date.now();
    receiveChange(id).catch(error => console.warn('Business card distribution sync:', error));
  }
  window.addEventListener('focus', () => syncOpenCard(true));
  document.addEventListener?.('visibilitychange', () => syncOpenCard(true));
  if (typeof setInterval === 'function') setInterval(() => syncOpenCard(false), 45000);
  window.addEventListener('storage', event => {
    if (event.key !== 'bsd-distribution-change' || !event.newValue) return;
    try { const message = JSON.parse(event.newValue); if (message.id) receiveChange(message.id); } catch (_){}
  });

  window.BSDBusinessDistribution = {
    notify,
    isDirty(id){ return rows.has(id) && dirty(rows.get(id)) && !!embedded.get(id)?.isConnected; },
    async saveEmbedded(id){
      const row = rows.get(id); if (!row || busy || !dirty(row)) return;
      busy = true; row.error = ''; render(row);
      try { await saveRow(row); await bsdRevalidateOpenBizForm(id); }
      catch (error) { row.error = error.message || 'שמירת ההפצה נכשלה'; }
      finally { busy = false; render(row); }
      return !row.error;
    },
    async mount(host, id){
      embedded.set(id,host); host.textContent='טוען את ההפצה המשותפת…';
      host.onchange=onChange;
      host.onclick=event=>{
        if(event.target.closest('[data-embedded-save]')) { window.BSDBusinessDistribution.saveEmbedded(id); return; }
        if(event.target.closest('[data-embedded-reload]')) { refreshRow(id); return; }
        onAction(event);
      };
      try {
        const [b,grants,channels,staff,requests]=await Promise.all([freshBusiness(id),freshGrants(id),loadChannels(id),db().rpc('get_active_users_basic').then(unwrap),CURRENT_PROFILE.role==='admin'?facebookRequestsQuery().eq('related_id',id).limit(1).then(unwrap):[]]);
        await readIndividualPolicy(id);
        if(!host.isConnected || embedded.get(id)!==host)return;
        users=staff||[];
        const candidates=users.filter(user=>/^(אדם|adam)(?:\s|$)/i.test((user.full_name||'').trim()));
        adam=candidates.length===1?candidates[0]:null;
        rows.set(id,makeRow(b,grants,channels,requests.length>0));render(rows.get(id));
      } catch(error) {host.textContent='טעינת ההפצה נכשלה: '+error.message;}
    },
    open(){
      document.getElementById('businessListPage').hidden = true;
      page.hidden = false;
      document.title = 'מרכז שליטה ובקרה | BSD CRM';
      if (!controlHeader) installCompactView();
      rowsElement.addEventListener('change', onChange);
      rowsElement.addEventListener('click', onAction);
      search.addEventListener('input', filter);
      businessSelect.addEventListener('change', filter);
      showAllButton.addEventListener('click', () => {
        search.value = '';
        businessSelect.value = '';
        filter();
      });
      saveButton.addEventListener('click', save);
      reloadButton.addEventListener('click', () => {
        if ([...rows.values()].some(dirty) && !window.confirm('רענון יבטל את השינויים שטרם נשמרו. להמשיך?')) return;
        load();
      });
      window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
      window.addEventListener('focus', refresh);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
      window.addEventListener('beforeunload', event => {
        if (![...rows.values()].some(dirty)) return;
        event.preventDefault();
        event.returnValue = '';
      });
      load();
    }
  };
})();

