(function(root){
  const aliases={owner:'details',finance:'details',mgmt:'details',notes:'meetings',summaries:'files',matches:'access',other:'details'};
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=value=>value===null||value===undefined||value===''?'חסר נתון':Number(value).toLocaleString('he-IL')+' ₪';
  const signerFields={legal_name:'שם משפטי',id_number:'מספר עוסק או חברה',entity_type:'סוג המספר',signer_address:'כתובת החותם',signer_city:'עיר החותם',address:'כתובת העסק',city:'עיר העסק',owner_name:'שם הבעלים',owner_phone:'טלפון',owner_email:'דואר אלקטרוני',agreement_status:'מצב ההסכם'};
  const fields=[...Object.keys(signerFields),'asking_price','annual_revenue','operating_profit','net_profit','employees_count','years_active','internal_name','short_description','financials_avg_meta'];
  const extraFields={hours:'שעות פעילות',municipal_tax:'ארנונה',area_sqm:'שטח המקום במ״ר',rent:'שכירות חודשית',lease_remaining:'יתרת חוזה שכירות',inventory_desc:'מלאי',inventory_value:'שווי מלאי',equipment:'ציוד',customers:'אופי הלקוחות',suppliers:'ספקים',strengths:'חוזקות',weaknesses:'אתגרים',competitors:'מתחרים',seasonality:'עונתיות',key_employees:'עובדי מפתח',general_impressions:'רשמים מהפגישה'};
  let state=null,sequence=0;
  function resolveYears(manual,extracted){
    const rows=new Map();
    for(const row of extracted||[])rows.set(row.year+':'+(row.period||'unspecified'),{...row});
    for(const row of manual||[])rows.set(row.year+':'+(row.period||'full'),{...row,manual:true,conflicts:[]});
    return [...rows.values()].filter(r=>Number.isInteger(Number(r.year))).sort((a,b)=>b.year-a.year);
  }
  function currentBusiness(){
    if(!state)return {};
    const b={...state.business};
    for(const key of fields){const el=document.getElementById(key);if(!el)continue;b[key]=['asking_price','annual_revenue','operating_profit','net_profit','employees_count','years_active'].includes(key)?(el.value===''?null:Number(el.value)):el.value;}
    if(state.manualBaseline)b.brief_financial_years=manualYears();
    b.intake_details=readDetails();
    return b;
  }
  function active(){return !!state&&document.getElementById('overlay')?.classList.contains('open')&&document.getElementById('bizForm')?.dataset.bizId===(state.business.id||'')&&document.getElementById('smartBusinessBrief');}
  function financialCell(row,key){
    if(row.conflicts?.includes(key))return '<strong class="smart-warning">סתירה בין מקורות</strong>';
    if(row[key]==null)return '<span>לא נמסר</span>';
    const source=row.sources?.[key]?.map(v=>v.source).join(' • ')||row.source||'הזנה בכרטיס';
    return '<bdi>'+money(row[key])+'</bdi><small>'+esc(source)+'</small>';
  }
  function renderBrief(){
    const box=active();if(!box)return;
    const b=currentBusiness(),data=state.data||{},years=resolveYears(b.brief_financial_years,data.financial_years);
    const details=Object.entries(extraFields).filter(([key])=>String(b.intake_details[key]??'').trim());
    const updated=state.stale?'<p class="smart-warning" role="status">המקורות השתנו. הנתונים הכספיים שנשאבו ממסמכים ממתינים לקריאה מחדש.</p>':'';
    const unsaved=fields.some(key=>{const el=document.getElementById(key);return el&&String(b[key]??'')!==String(state.business[key]??'');});
    box.innerHTML=`<div class="smart-section-heading"><h2>תקציר העסק לשיחה עם קונה</h2><button type="button" class="btn btn-ghost" data-smart="refresh">רענון מהמקורות</button></div>
      <div class="smart-asking"><span>מחיר מבוקש נוכחי</span><strong><bdi>${money(b.asking_price)}</bdi></strong></div>
      ${unsaved?'<p class="smart-warning">מוצגים גם שינויים בטופס שטרם נשמרו.</p>':''}
      <div class="smart-live-values"><div>מחזור שנתי בכרטיס<strong><bdi>${money(b.annual_revenue)}</bdi></strong><small>${esc(b.financials_avg_meta?.annual_revenue?.label||'השנה לא צוינה בכרטיס')}</small></div><div>רווח תפעולי בכרטיס<strong><bdi>${money(b.operating_profit)}</bdi></strong><small>${esc(b.financials_avg_meta?.operating_profit?.label||'התקופה לא צוינה')}</small></div><div>רווח נקי בכרטיס<strong><bdi>${money(b.net_profit)}</bdi></strong><small>${esc(b.financials_avg_meta?.net_profit?.label||'התקופה לא צוינה')}</small></div></div>
      <section class="smart-frame"><h3>מחזורים ורווחים לפי שנים</h3>${updated}${years.length?`<div class="smart-finance-scroll"><table class="smart-year-table"><thead><tr><th>שנה</th><th>מחזור</th><th>רווח גולמי</th><th>רווח תפעולי</th><th>רווח לפני מס</th><th>רווח נקי</th></tr></thead><tbody>${years.map(row=>`<tr><th>${esc(row.year)}<small>${periodText(row)}</small></th><td>${financialCell(row,'revenue')}</td><td>${financialCell(row,'gross_profit')}</td><td>${financialCell(row,'operating_profit')}</td><td>${financialCell(row,'pretax')}</td><td>${financialCell(row,'net_profit')}</td></tr>`).join('')}</tbody></table></div>`:'<p>טרם נמצאו נתונים נפרדים לפי שנים. אין להציג את המחזור הכללי כאילו הוא שייך לשנה מסוימת.</p>'}<button type="button" class="btn btn-ghost" data-smart="edit-years">הזנת נתונים לפי שנים</button></section>
      <section class="smart-frame"><h3>מה חשוב לדעת על העסק</h3><div class="smart-paragraph">${esc(b.short_description||data.overview||'תיאור העסק טרם הוזן.')}</div>${data.highlights?.length?'<ul>'+data.highlights.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>':''}<p><strong>עובדים:</strong> ${b.employees_count??'חסר נתון'} <strong>שנות פעילות:</strong> ${b.years_active??'חסר נתון'}</p></section>
      ${details.length?'<section class="smart-frame"><h3>נתוני תפעול מהכרטיס ומהפגישות</h3><dl class="smart-evidence">'+details.map(([key,label])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(b.intake_details[key])+'</dd></div>').join('')+'</dl></section>':''}
      ${data.omitted_sources?.length?'<details class="smart-frame"><summary>מקורות שלא נקראו במלואם</summary><ul>'+data.omitted_sources.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul></details>':''}
      <p class="smart-source-note">המחיר והנתונים שבכרטיס מוצגים ישירות מהשדות המקוריים. נתוני מסמכים מוצגים עם מקור ותקופה.</p>
      ${state.pendingChanges?.length?'<p class="smart-warning">יש שינויי תוכן שמצריכים בדיקת קבצים או פרסומים קיימים. שינוי מספר בתמונה, במסמך שכבר נשלח או בפוסט ישן בפייסבוק דורש יצירת גרסה מעודכנת וחיבור לערוץ הפרסום.</p>':''}
      <div class="smart-actions"><button type="button" class="btn btn-primary" data-smart="pdf">הורדת תקציר PDF</button><button type="button" class="btn btn-ghost" data-smart="generate" ${state.generating?'disabled':''}>${state.generating?'קורא שיחות ומסמכים…':'קריאת כל המקורות באמצעות AI'}</button></div><p id="smartBriefStatus" role="status">${esc(state.message||'')}</p>`;
    box.querySelectorAll('[data-smart]').forEach(button=>button.onclick=()=>action(button.dataset.smart));
  }
  async function invoke(action){const result=await root.bsdInvokeAiFn('business-card-brief',{body:{business_id:state.business.id,action}});if(result.error)throw new Error(result.error.message);if(result.data?.error)throw new Error(result.data.error);return result.data;}
  async function load(generate=false){
    if(!active()||!state.business.id||state.loading)return;
    state.loading=true;
    const token=state.token;state.message=generate?'קורא את כל המקורות המקושרים לעסק…':'בודק את המקורות העדכניים…';state.generating=generate;renderBrief();
    try{
      const result=await invoke(generate?'generate':'read');if(state?.token!==token||!active())return;
      state.data=result.data;state.stale=result.stale;state.message=result.generated_at?'קריאת המקורות האחרונה: '+new Date(result.generated_at).toLocaleString('he-IL'):'';
      if(generate){await refresh();if(state?.token!==token||!active())return;}
      if(result.pending_changes)state.pendingChanges=result.pending_changes;
      if(result.conversations)renderConversations(result.conversations);
      if(result.source_errors?.length)state.message+=' • לא ניתן לקרוא: '+result.source_errors.join(', ');
      if(!generate&&result.stale&&state.attemptedHash!==result.source_hash){state.attemptedHash=result.source_hash;state.generating=false;state.loading=false;renderBrief();return load(true);}
    }catch(error){if(state?.token!==token)return;state.message='קריאת המקורות לא הושלמה: '+error.message;}
    if(state?.token===token){state.generating=false;state.loading=false;renderBrief();}
  }
  function renderConversations(groups){
    const box=document.getElementById('smartConversationHistory');if(!box)return;
    const rows=[...(groups.notes||[]).map(n=>({date:n.created_at,label:'הערת עסק',text:n.note_text})),...(groups.leadNotes||[]).map(n=>({date:n.created_at,label:'הערה מהליד המקושר',text:n.note_text})),...(groups.calls||[]).map(n=>({date:n.started_at,label:'שיחת טלפון מהליד המקושר',text:[n.ai_gist,n.ai_body,n.transcript].filter(Boolean).join('\n\n')})),...(groups.sellerRows||[]).flatMap(n=>['meeting_summary','intake_conversation_summary','intake_important_details','current_business_info'].filter(k=>n[k]).map(k=>({date:null,label:'מידע מהליד המקושר',text:n[k]})))].filter(n=>n.text).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
    box.innerHTML=rows.length?rows.map(n=>`<details class="smart-frame"><summary>${esc(n.label)} ${n.date?esc(new Date(n.date).toLocaleDateString('he-IL')):''}</summary><div class="smart-paragraph">${esc(n.text)}</div></details>`).join(''):'<p>אין עדיין שיחות נוספות מהליד המקושר.</p>';
  }
  function openTab(id){root.bsdActivateBizTab(aliases[id]||id);}
  async function action(name){
    if(name==='refresh')await refresh();
    if(name==='generate')await load(true);
    if(name==='edit-years'){const edit=document.querySelector('#modalBox .smart-edit-card');if(edit)edit.click();else openTab('details');document.getElementById('smartYearEditor')?.scrollIntoView({behavior:'smooth',block:'start'});}
    if(name==='pdf')await downloadPdf();
  }
  async function downloadPdf(){
    if(!active())return;
    const button=document.querySelector('[data-smart="pdf"]');if(button)button.disabled=true;
    try{
      const bodyEl=document.createElement('div');bodyEl.dir='rtl';bodyEl.style.cssText='font-family:Arial;font-size:15px;line-height:1.7;color:#152645';
      const b=currentBusiness();bodyEl.innerHTML=`<h2>מחיר מבוקש: ${esc(money(b.asking_price))}</h2><p>מחזור בכרטיס: ${esc(money(b.annual_revenue))}</p><p>רווח תפעולי: ${esc(money(b.operating_profit))} • רווח נקי: ${esc(money(b.net_profit))}</p>`;
      const table=document.querySelector('.smart-year-table');if(table){const copy=table.cloneNode(true);copy.style.cssText='display:table!important;width:100%;border-collapse:collapse;min-width:0';for(const row of copy.querySelectorAll('tr'))row.style.cssText='display:table-row!important';for(const cell of copy.querySelectorAll('th,td'))cell.style.cssText='display:table-cell!important;border:1px solid #64748b;padding:8px;font-size:14px;text-align:right';bodyEl.append(copy);}
      if(state.stale){const warning=document.createElement('p');warning.textContent='נתוני המסמכים ממתינים לקריאה מחדש. המחיר והנתונים הכלליים הם השדות הנוכחיים בכרטיס.';bodyEl.prepend(warning);}
      const text=document.createElement('div');text.style.whiteSpace='pre-wrap';text.textContent=b.short_description||state.data?.overview||'';bodyEl.append(text);
      const {blob}=await root.bsdRenderBrandedPdf({titleText:'תקציר עסק פנימי • '+b.internal_name,subtitleText:new Date().toLocaleString('he-IL'),bodyEl});
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='תקציר עסק '+(b.business_number||'')+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch(error){state.message='הפקת PDF נכשלה: '+error.message;renderBrief();}finally{if(button)button.disabled=false;}
  }
  function periodText(row){
    if(row.period==='partial')return 'תקופה חלקית';
    if(row.period==='full')return 'שנה מלאה';
    if(!row.period)return 'התקופה לא צוינה';
    return row.period==='unspecified'?'התקופה לא צוינה':esc(row.period);
  }
  function yearEditor(){
    const wrapper=document.createElement('section');wrapper.id='smartYearEditor';wrapper.className='smart-frame';
    const manual=state.business.brief_financial_years||[];
    const first=new Date().getFullYear();
    const rows=manual.map((row,index)=>({row,index})).filter(({row})=>Number.isInteger(Number(row.year)));
    for(const year of [first,first-1,first-2,first-3])if(!rows.some(x=>Number(x.row.year)===year))rows.push({row:{year},index:-1});
    wrapper.innerHTML='<h3>נתונים כספיים לפי שנים</h3><p>יש לציין מקור ותקופה. אפשר להזין אפס או הפסד.</p>'+rows.sort((a,b)=>b.row.year-a.row.year).map(({row:r,index},i)=>{
      const period=r.period||(index<0?'unspecified':'full');
      const periods={full:'שנה מלאה',partial:'תקופה חלקית',unspecified:'טרם צוין'};
      if(!Object.hasOwn(periods,period))periods[period]=period;
      const prefix='smart_'+i+'_';
      return `<fieldset class="smart-year-edit" data-index="${index}" data-year="${Number(r.year)}"><legend>${Number(r.year)}</legend>${[['revenue','מחזור'],['gross_profit','רווח גולמי'],['operating_profit','רווח תפעולי'],['pretax','רווח לפני מס'],['net_profit','רווח נקי']].map(([key,label])=>`<label>${label}<input type="number" step="any" id="${prefix+key}" data-year-field="${key}" value="${esc(r[key]??'')}"></label>`).join('')}<label>מקור ותקופה<input type="text" id="${prefix}source" data-year-field="source" value="${esc(r.source||'')}"></label><label>סוג תקופה<select id="${prefix}period" data-year-field="period">${Object.entries(periods).map(([k,v])=>`<option value="${esc(k)}" ${period===k?'selected':''}>${esc(v)}</option>`).join('')}</select></label></fieldset>`;
    }).join('');
    return wrapper;
  }
  function manualYears(){
    const existing=state.business.brief_financial_years||[],rows=existing.slice();
    for(const group of document.querySelectorAll('#smartYearEditor .smart-year-edit')){
      const idx=Number(group.dataset.index),original=existing[idx]||{}, row={...original,year:Number(group.dataset.year)};
      let filled=false;
      for(const el of group.querySelectorAll('[data-year-field]')){
        const key=el.dataset.yearField;
        if(el.type==='number'&&el.value!=='')filled=true;
        if(el.value===''&&original[key]==null)continue;
        if(key==='period'&&idx>=0&&!original.period&&el.value==='full')continue;
        row[key]=el.type==='number'?(el.value===''?null:Number(el.value)):el.value;
      }
      if(idx>=0)rows[idx]=row;else if(filled)rows.push(row);
    }
    return rows;
  }
  function readDetails(){
    const details={...state.business.intake_details};
    for(const el of document.querySelectorAll('#bizForm [data-intake]')){
      if(String(details[el.dataset.intake]??'')!==el.value)details[el.dataset.intake]=el.value;
    }
    return details;
  }
  function intakeEditor(){
    const section=document.createElement('section');section.className='smart-frame';section.innerHTML='<h3>תפעול ומידע מטופס הפגישה</h3><div class="form-grid">'+Object.entries(extraFields).map(([key,label])=>`<label class="field">${esc(label)}<textarea id="smart_intake_${key}" data-intake="${key}" rows="2">${esc(state.business.intake_details?.[key]??'')}</textarea></label>`).join('')+'</div>';return section;
  }
  async function prepareSave(payload){
    if(!state||!active())return;
    const years=manualYears();if(JSON.stringify(years)!==JSON.stringify(state.manualBaseline))payload.brief_financial_years=years;
    const details=readDetails();
    if(JSON.stringify(details)!==JSON.stringify(state.intakeBaseline))payload.intake_details=details;
    // Old forms cannot silently overwrite a new price or financial value from another screen.
    const keys=[...Object.keys(signerFields),'asking_price','annual_revenue','operating_profit','net_profit','brief_financial_years','intake_details'];
    if(!state.business.id)return;
    const {data:fresh,error}=await root.supabaseClient.from('businesses').select([...keys,'updated_at'].join(',')).eq('id',state.business.id).single();if(error)throw error;
    if(fresh.updated_at)document.getElementById('bizForm').dataset.smartExpectedVersion=fresh.updated_at;
    for(const key of keys){
      if(!(key in payload))continue;
      const clean=value=>key in signerFields ? signerValue(key,value) : value??null;
      const old=clean(state.saveBaseline[key]),now=clean(fresh[key]),mine=clean(payload[key]);
      if(JSON.stringify(mine)===JSON.stringify(old)){delete payload[key];continue;}
      const label=signerFields[key]||{asking_price:'מחיר מבוקש',annual_revenue:'מחזור שנתי',operating_profit:'רווח תפעולי',net_profit:'רווח נקי',brief_financial_years:'נתונים לפי שנים',intake_details:'פרטי טופס הפגישה'}[key];
      if(JSON.stringify(now)!==JSON.stringify(old)&&JSON.stringify(now)!==JSON.stringify(mine))throw new Error('הנתון '+label+' השתנה במערכת בזמן שהכרטיס היה פתוח. רענן ובדוק לפני שמירה.');
    }
  }
  function signerValue(key,value){
    if(key==='owner_phone')return String(value??'').replace(/[^0-9]/g,'').replace(/^972(?=[1-9])/,'0');
    return String(value??'').trim()||(key==='agreement_status'?'אין הסכם':'');
  }
  function refreshSigner(data){
    if(!active()||state.business.id!==data.id||document.getElementById('bizForm').dataset.saving)return;
    for(const key of Object.keys(signerFields)){
      const el=document.getElementById(key);
      if(!el||!(key in data)||document.activeElement===el||signerValue(key,el.value)!==signerValue(key,state.saveBaseline[key]))continue;
      if(signerValue(key,el.value)!==signerValue(key,data[key])){
        if(el.tagName==='SELECT'&&data[key]&&![...el.options].some(o=>o.value===data[key]))el.add(new Option(data[key],data[key]));
        el.value=data[key]??(key==='agreement_status'?'אין הסכם':'');
      }
      state.business[key]=state.saveBaseline[key]=data[key];
    }
  }
  async function refresh(){
    if(!active()||!state.business.id||document.getElementById('bizForm').classList.contains('smart-editing'))return;
    const token=state.token;const {data,error}=await root.supabaseClient.from('businesses').select('*').eq('id',state.business.id).single();if(error||state?.token!==token||!active()||document.getElementById('bizForm').classList.contains('smart-editing'))return;
    refreshSigner(data);
    for(const key of fields){
      if(key in signerFields)continue;
      const el=document.getElementById(key);
      if(!el||String(el.value??'')!==String(state.business[key]??''))continue;
      if(el.value!==String(data[key]??'')){
        el.value=data[key]??'';
        if(key==='short_description')root.bsdSetBizBaselineField?.(data.id,key,el.value,data[key]);
      }
      state.saveBaseline[key]=data[key];
    }
    const next={...state.business,...data};
    for(const [key,clean] of [['brief_financial_years',JSON.stringify(manualYears())===JSON.stringify(state.manualBaseline)],['intake_details',JSON.stringify(readDetails())===JSON.stringify(state.intakeBaseline)]]){
      if(!clean){next[key]=state.business[key];continue;}
      if(JSON.stringify(next[key])===JSON.stringify(state.business[key]))continue;
      state.business[key]=state.saveBaseline[key]=next[key];
      if(key==='brief_financial_years'){
        document.getElementById('smartYearEditor')?.replaceWith(yearEditor());
        state.manualBaseline=manualYears();
      }else{
        for(const el of document.querySelectorAll('#bizForm [data-intake]'))el.value=next[key]?.[el.dataset.intake]??'';
        state.intakeBaseline=readDetails();
      }
    }
    if(JSON.stringify(next.financials_avg_meta)!==JSON.stringify(state.business.financials_avg_meta))root.BSDEconFill?.refreshSaved?.(data.id,data);
    state.business=next;renderBrief();if(!state.loading)await load(false);
  }
  async function downloadLatestSummaryPdf(businessId,documentType){
    const {data,error}=await root.supabaseClient.from('business_sale_files').select('storage_path,file_name').eq('business_id',businessId).eq('document_type',documentType).eq('status','active').is('deleted_at',null).order('created_at',{ascending:false}).limit(1).maybeSingle();
    if(error)throw error;if(!data?.storage_path)throw new Error('לא נמצא PDF מעודכן להורדה');
    return root.bsdOpenPrivateFile({bucket:'business-files',path:data.storage_path,downloadName:data.file_name||true,label:'התקציר'});
  }
  function compactHeader(modal){
    const header=modal.querySelector('.biz-sticky-top');
    if(!header||header.dataset.compactHeader)return;
    header.dataset.compactHeader='true';
    const title=header.querySelector('h3');
    const back=header.querySelector('.smart-back');
    const actions=header.querySelector('.biz-header-actions');
    const quickActions=header.querySelector('.smart-quick-actions');
    const agreement=header.querySelector('.smart-agreement');
    if(title?.querySelector('.biz-name-big')){
      [...title.childNodes].filter(node=>node.nodeType===3&&/עריכת עסק/.test(node.textContent)).forEach(node=>node.remove());
    }
    if(back){back.textContent='→';back.setAttribute('aria-label','חזרה לרשימת העסקים');back.title='חזרה לרשימת העסקים';}
    const save=actions?.querySelector('button[type="submit"]');
    if(save){save.classList.add('smart-save');save.textContent='שמירה';save.setAttribute('aria-label','שמירת השינויים בכרטיס העסק');}
    actions?.querySelectorAll('button[type="button"]').forEach(button=>{button.classList.add('smart-header-cancel');button.hidden=true;});
    const contactButton=document.createElement('button');
    contactButton.type='button';contactButton.className='smart-header-contact';contactButton.textContent='תקשורת';
    contactButton.title='חיוג, וואטסאפ, מייל והסכם';contactButton.setAttribute('aria-haspopup','dialog');
    const dialog=document.createElement('dialog');dialog.className='smart-dialog smart-contact-dialog';dialog.setAttribute('aria-label','תקשורת והסכם');
    const heading=document.createElement('h3');heading.textContent='תקשורת והסכם';dialog.append(heading);
    if(quickActions){
      dialog.append(quickActions);
      quickActions.querySelectorAll('button').forEach(button=>{
        const handler=button.onclick;
        button.onclick=event=>{dialog.close();if(handler)handler.call(button,event);};
      });
    }
    // 13.12.2026 (Baruch): agreement status, view/download and «שליחת הסכם» stay open at the top of the card (not inside «תקשורת»)
    if(agreement)agreement.open=true;
    const keep=new Set([title,back,actions,agreement,document.getElementById('bizFormError'),document.getElementById('bizDupBanner')]);
    for(const node of [...header.children])if(!keep.has(node))dialog.append(node);
    const close=document.createElement('button');close.type='button';close.className='btn btn-ghost';close.textContent='סגירה';close.onclick=()=>dialog.close();dialog.append(close);
    contactButton.onclick=()=>dialog.showModal();header.append(contactButton);modal.append(dialog);
  }
  function mountDirectEdit(modal,business){
    if(business&&(business.is_archived||!root.canManageBiz?.(business)))return;
    const form=modal.querySelector('#bizForm');
    const scroller=form.querySelector('.biz-tabpanes');
    const price=form.querySelector('#asking_price');
    const edit=document.createElement('button');
    edit.type='button';edit.className='smart-edit-card';edit.textContent='עריכת כרטיס';
    edit.setAttribute('aria-controls','bizForm');
    const row=modal.querySelector('.agr-actions-row');
    if(row)row.prepend(edit);else modal.querySelector('.biz-sticky-top').append(edit);
    // Keep the original inputs, listeners, permissions and save path. Move the whole
    // financial section together so the first editable field is the asking price.
    const heading=form.querySelector('#bizFinanceHeading');
    const financial=[];
    if(heading){
      financial.push(heading);
      for(let el=heading.nextElementSibling;el&&!el.classList.contains('section-h');el=el.nextElementSibling)financial.push(el);
    }
    const marker=document.createComment('finance');
    const opened=[];
    edit.onclick=()=>{
      const editing=form.classList.toggle('smart-editing');
      edit.textContent=editing?'חזרה לתצוגה':'עריכת כרטיס';
      if(editing){
        if(heading){
          heading.before(marker);
          heading.parentElement.prepend(...financial);
        }
        for(const fold of form.querySelectorAll('details:not([open])')){
          if(!fold.querySelector('textarea,input:not([type="hidden"]),select'))continue;
          fold.open=true;opened.push(fold);
        }
        if(scroller)scroller.scrollTop=0;
        price?.focus({preventScroll:true});
      }else{
        if(marker.parentNode)marker.replaceWith(...financial);
        for(const fold of opened.splice(0))fold.open=false;
        openTab('brief');renderBrief();
        if(scroller)scroller.scrollTop=0;
      }
    };
    for(const input of form.querySelectorAll('#asking_price,#annual_revenue,#operating_profit,#net_profit')){
      input.inputMode='decimal';input.step='any';
      input.addEventListener('paste',event=>{
        const text=event.clipboardData?.getData('text')?.replace(/[\u200e\u200f]/g,'').trim();
        if(!text||!/^₪?\s*-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*₪?$/.test(text)||!/[₪,]/.test(text))return;
        event.preventDefault();
        input.value=text.replace(/[₪,\s]/g,'');
        input.dispatchEvent(new Event('input',{bubbles:true}));
      });
    }
  }
  function mount(business){
    state={business:{...(business||{})},saveBaseline:{...(business||{})},token:++sequence,data:null,stale:false,generating:false,message:'',autoAttempted:false};
    const modal=document.getElementById('modalBox');modal.classList.add('smart-business-card');
    const details=modal.querySelector('.biz-tabpane[data-tab="details"]');
    const years=yearEditor();details?.append(years,intakeEditor());state.manualBaseline=manualYears();state.intakeBaseline=readDetails();
    const files=modal.querySelector('.biz-tabpane[data-tab="files"]');
    if(files&&business&&document.getElementById('anon_summary')){
      const guide=document.createElement('section');guide.className='smart-frame';guide.innerHTML=`<h3>הדגשים שלי לתקציר האנונימי</h3><label for="anon_summary_guidance">מה להדגיש ועל מה להתייחס</label><textarea id="anon_summary_guidance" rows="4" maxlength="5000" placeholder="דגשים שיווקיים והוראות לניסוח. הנתונים חייבים להופיע במקורות.">${esc(business.anon_summary_guidance||'')}</textarea><p>הדגשים נלקחים בחשבון ביצירת התקציר. אפשר לערוך את הנוסח לפני האישור.</p>`;files.prepend(guide);
    }
    const meetings=modal.querySelector('.biz-tabpane[data-tab="meetings"]');
    if(meetings){const history=document.createElement('section');history.className='smart-frame';history.innerHTML='<h3>שיחות והערות מהעסק ומהליד המקושר</h3><div id="smartConversationHistory">טוען…</div>';meetings.prepend(history);}
    const title=modal.querySelector('.biz-sticky-top h3');if(title){const back=document.createElement('button');back.type='button';back.className='btn btn-ghost smart-back';back.textContent='חזרה לרשימה';back.onclick=()=>root.cancelBizForm();title.before(back);}
    const contact=document.createElement('div');contact.className='smart-quick-actions';contact.innerHTML='<button type="button" data-quick="phone">חיוג</button><button type="button" data-quick="wa">וואטסאפ</button><button type="button" data-quick="email">מייל</button><button type="button" data-quick="agreement">הסכם</button>';
    modal.querySelector('.biz-sticky-top')?.append(contact);
    contact.querySelectorAll('[data-quick]').forEach(button=>button.onclick=()=>quick(button.dataset.quick));
    const existingContacts=modal.querySelector('[data-card-contacts]');if(existingContacts)existingContacts.hidden=true;
    const agreement=modal.querySelectorAll('.biz-sticky-top>.agr-note,.biz-sticky-top>.agr-upload-row');if(agreement.length){const fold=document.createElement('details');fold.className='smart-agreement';fold.innerHTML='<summary>סטטוס ההסכם והמסמכים</summary>';for(const el of agreement)fold.append(el);modal.querySelector('.biz-sticky-top').append(fold);}
    compactHeader(modal);mountDirectEdit(modal,business);
    const tracked=['anon_summary_guidance',...document.querySelectorAll('[data-year-field],[data-intake]')].map(x=>typeof x==='string'?x:x.id);if(typeof BIZ_TRACKED_FIELDS!=='undefined')tracked.forEach(key=>{if(!BIZ_TRACKED_FIELDS.includes(key))BIZ_TRACKED_FIELDS.push(key);});
    document.getElementById('bizForm').addEventListener('input',()=>renderBrief());
    document.getElementById('bizForm').addEventListener('change',()=>renderBrief());
    if(business&&root.BSDBusinessDistribution?.mount){const area=document.getElementById('smartSharedDistribution');if(area)root.BSDBusinessDistribution.mount(area,business.id);}
    if(files&&document.getElementById('smartSharedDistribution')){
      const gallery=document.getElementById('bsdPublicPhotoGallery')?.closest('section');
      const publisher=document.getElementById('bsdSitePublisher');
      if(gallery){const fold=document.createElement('details');fold.className='smart-frame';fold.innerHTML='<summary>תמונות העסק ובחירת תמונה לאתר</summary>';fold.append(gallery);files.append(fold);}
      if(publisher){const fold=document.createElement('details');fold.className='smart-frame';fold.innerHTML='<summary>מלל ותמונת פרסום באתר</summary>';fold.append(publisher);files.append(fold);}
      const legacy=document.getElementById('bizAllAgents')?.closest('section');if(legacy)legacy.classList.add('smart-distribution-legacy');
    }
    renderBrief();if(business)load(false);
  }
  function quick(kind){
    const b=currentBusiness();
    if(kind==='phone'||kind==='wa'){
      const html=root.BSDRecordActions.phoneLinks([b.owner_phone]);const box=document.createElement('div');box.innerHTML=html;const link=box.querySelector(kind==='phone'?'.bsd-contact-call':'.bsd-contact-wa');
      if(!link)return root.toast('לא הוזן מספר טלפון תקין');document.body.append(link);link.click();link.remove();return;
    }
    if(kind==='email'){if(!b.owner_email||!/^\S+@\S+\.\S+$/.test(b.owner_email))return root.toast('לא הוזן מייל תקין');const a=document.createElement('a');a.href='mailto:'+b.owner_email;a.click();return;}
    if(kind==='agreement'){
      const dialog=document.createElement('dialog');dialog.className='smart-dialog';dialog.innerHTML='<h3>הסכם התקשרות</h3><div class="smart-actions">'+(b.id&&root.canSendAgreement()?'<button type="button" data-agreement="send" class="btn btn-primary">שליחת הסכם</button>':'')+(b.agreement_status==='יש הסכם חתום'&&root.BSDSignedView?'<button type="button" data-agreement="view" class="btn btn-ghost">צפייה בהסכם החתום</button>':'')+'<button type="button" data-agreement="upload" class="btn btn-ghost">העלאת הסכם חתום</button><button type="button" data-agreement="close" class="btn btn-ghost">סגירה</button></div>';
      dialog.onclick=event=>{const action=event.target.closest('[data-agreement]')?.dataset.agreement;if(!action)return;dialog.close();dialog.remove();if(action==='send')root.sendAgreementForBiz(b.id);if(action==='view')root.BSDSignedView.open('businesses',b.id,document.querySelector('.smart-header-contact'));if(action==='upload'){const fold=document.querySelector('.smart-agreement');if(fold)fold.open=true;root.triggerManualAgreementUpload();}};document.body.append(dialog);dialog.showModal();
    }
  }
  if(typeof document!=='undefined'){
    let last=0;setInterval(()=>{if(!active()||document.hidden||Date.now()-last<28000)return;last=Date.now();refresh().catch(()=>{});},30000);
    root.addEventListener?.('focus',()=>{if(active())refresh().catch(()=>{});});
  }
  const api={aliases,resolveYears,money,mount,compactHeader,prepareSave,refreshSigner,refresh,load,downloadPdf,downloadLatestSummaryPdf};root.BSDSmartCard=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);

