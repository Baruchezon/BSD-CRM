(function(root){
  'use strict';
  const labels = [
    [/חנות (?:למכירת )?(?:פירות וירקות|ירקות ופירות)|ירקני[יה]/,'חנות הפירות והירקות'],
    [/קיוסק|פיצוצי/,'הקיוסק'],
    [/מינימרקט|מיני מרקט|סופרמרקט/,'המינימרקט'],
    [/בניי?ה מתועשת|בתים מודולריים|עסק בתחום הבניי?ה/,'העסק בתחום הבנייה'],
    [/מאפי[יה]|מאפים|מוצרי מאפה/,'המאפייה'],
    [/בית מלון|מלונאות/,'בית המלון'],
    [/בר.מסעדה|בר.דיינר/,'הבר והמסעדה'],
    [/בית אופנה/,'בית האופנה'],
    [/טכנולוגיה והדיגיטל/,'העסק בתחום הדיגיטל'],
    [/בית קפה/,'בית הקפה'],[/מסעדה/,'המסעדה'],[/מוסך/,'המוסך'],
    [/חנות בגדים/,'חנות הבגדים'],[/מכון כושר/,'מכון הכושר']
  ];
  // Internal names and business numbers are only shown to the operator.
  function describe(b){
    for(const field of [b.anon_display_name,b.anonymous_name,b.field,b.subcategory,b.category]){
      const hit=labels.find(([pattern])=>pattern.test(field||''));
      if(hit)return hit[1];
    }
    return '';
  }
  function firstName(b){
    return (String(b.first_name||'').trim()||String(b.full_name||'').trim()).split(/\s+/)[0];
  }
  function greeting(name,now=new Date()){
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',hour:'2-digit',hourCycle:'h23'}).format(now));
  const wish=hour<5?'':hour<12?'בוקר טוב':hour<16?'צהריים טובים':hour<18?'אחר צהריים טובים':'ערב טוב';
  return name+(wish?', '+wish:'');
}
  function dealSubject(items){
    return items.length>1?items.slice(0,-1).join(', ')+' ו'+items.at(-1):items[0]||'העסקאות';
  }
  function message(name,items,now=new Date()){
    return 'שלום '+greeting(name,now)+', מה שלומך?\nאשמח לעדכון קצר לגבי '+dealSubject(items)+' שהעברתי לך לטיפול. יש התקדמות?\nתודה, ברוך';
  }
  function uniqueDeals(rows){
    const seen=new Set();
    return rows.filter(r=>{
      if(!r.business_id||seen.has(r.business_id))return false;
      seen.add(r.business_id);return true;
    });
  }
  function channel(st,auto=true,items=[]){
    const r=st?.record;
    if(!st?.ok||!r?.phone)return 'לא ניתן לאמת את פרטי הוואטסאפ. כדאי לבדוק את המספר בכרטיס.';
    if(r.opted_out)return 'הנמען ביקש להפסיק לקבל הודעות.';
    if(!st.configured||st.mode!=='live')return 'שליחה דרך 077 אינה פעילה כרגע.';
    if(!r.window_open){
      if(!auto)return 'כדי לפנות דרך 077 בלי שיחה קודמת יש לבחור בנוסח המוכן. מלל חופשי זמין בוואטסאפ האישי או בתוך 24 שעות מתשובה.';
      if(r.language!=='he')return 'התבנית לפנייה יזומה זמינה כרגע בעברית בלבד.';
      if(!st.ready?.includes('bsd_broker_deal_status_he'))return 'התבנית לפנייה יזומה עדיין אינה זמינה אצל הספק. אפשר לבדוק שוב או לפתוח בוואטסאפ האישי.';
      if(dealSubject(items).length>240||items.length>30)return 'יש לקצר את רשימת העסקאות כדי לשלוח תבנית דרך 077.';
    }
    return '';
  }
  const pure={describe,firstName,message,uniqueDeals,channel};
  if(typeof module!=='undefined'&&module.exports){module.exports=pure;return}
  async function getDeals(id){
    const rows=[];
    for(let start=0;;start+=500){
      const {data,error}=await root.supabaseClient.from('broker_deal_transfers')
        .select('business_id,businesses(internal_name,business_number,anon_display_name,anonymous_name,field,category,subcategory)')
        .eq('broker_id',id).order('recorded_at',{ascending:false}).order('id').range(start,start+499);
      if(error)throw error;
      rows.push(...data);
      if(data.length<500)return uniqueDeals(rows);
    }
  }
  async function open(b,buyer,estate){
    if(!b?.id||(!buyer&&b.status!=='פעיל')||b.is_archived||document.querySelector('dialog.bfw'))return;
    const W=root.BSDWhatsApp, record={table:buyer?'leads':'brokers',id:b.id};
    const compose=buyer?buyer.message:message;
    const checking=buyer?'בודק את פרטי הקונה…':'בודק את פרטי המתווך…';
    const name=firstName(b);
    if(!buyer&&!name){root.alert(buyer?'יש להשלים טלפון בכרטיס הקונה.':'יש להשלים שם פרטי וטלפון בכרטיס המתווך.');return}
    const d=document.createElement('dialog');
    d.dir='rtl'; d.className='bfw';d.setAttribute('aria-labelledby','bfw-title');
    d.innerHTML=`
    <header><div><h2 id="bfw-title">${buyer?'וואטסאפ לקונה':'וואטסאפ למתווך'}</h2><strong></strong> · <bdi dir="ltr"></bdi></div>
    <button type="button" data-close aria-label="סגירה">✕</button></header>
    <section class="bfw-body">
      <div class="bfw-modes" role="group" aria-label="בחירת נוסח">
        <button type="button" data-mode="ready" disabled>${buyer?'מעקב אחרי עסקים':'עדכון על עסקאות'}</button>
        <button type="button" data-mode="free" disabled>מלל חופשי</button>
      </div>
      <div class="bfw-grid">
        <aside><strong>${buyer?'עסקים שנשלחו לקונה':'עסקאות שהועברו'}</strong>
          <p>${buyer?'בחרו עסקים ובדקו את התיאור האנונימי שיופיע בהודעה.':'סמנו עסקאות להוספה. רק התיאור בשדה ייכנס להודעה.'}</p>
          <div class="bfw-list"></div>
        </aside>
        <div class="bfw-compose">
          <label for="bfw-text"><strong>נוסח ההודעה</strong></label>
          <textarea id="bfw-text" dir="auto" rows="6" maxlength="1600" readonly></textarea>
          <div class="bfw-under"><button data-edit type="button">עריכת הנוסח</button><span dir="ltr"></span></div>
          <p class="bfw-note" aria-live="polite"></p>
        </div>
      </div>
    </section>
    <footer><p role="status">${checking}</p>
      <div><button type="button" data-personal disabled>פתיחה בוואטסאפ האישי</button>
        <button type="button" data-api disabled>שליחה דרך 077</button>
        <button type="button" data-correct>תיקון מספר ל 077</button>
        <button type="button" data-refresh>בדיקה חוזרת</button></div>
    </footer>`;
    const el=s=>d.querySelector(s);
    const input=el('textarea'),aside=el('aside'),list=el('.bfw-list'),info=el('[role=status]'),note=el('.bfw-note');
    const personal=el('[data-personal]'),api=el('[data-api]'),refresh=el('[data-refresh]'),edit=el('[data-edit]');
    const ready=el('[data-mode=ready]'),free=el('[data-mode=free]');
    el('header strong').textContent=b.full_name||[b.first_name,b.last_name].filter(Boolean).join(' ');
    el('header bdi').textContent=b.phone;
    const greeting=(buyer?'היי':'שלום')+(name?' '+name:'')+',\n';
    let mode='ready',draft=greeting,st=null,loading=true,busy=false,dealsError=false;
    let selectedPhone=buyer?.draftPhone!=null&&buyer.draftPhone!==String(b.phone||'')?buyer.draftPhone:null;
    const options=[];
    function render(){
      const auto=mode==='ready';
      const picked=options.filter(x=>x.tick.checked).map(x=>x.field.value.trim());
      const missing=auto&&picked.some(x=>!x);
      const unselected=(buyer||estate)&&auto&&!picked.length;
      const hasDeals=options.length>0;
      options.forEach(x=>{x.tick.disabled=busy;x.field.disabled=busy});
      ready.disabled=busy||!hasDeals;
      free.disabled=busy;
      ready.setAttribute('aria-pressed',String(auto));free.setAttribute('aria-pressed',String(!auto));
      aside.hidden=!auto;
      edit.hidden=!auto;
      edit.disabled=busy||loading||!!unselected||missing;
      input.readOnly=auto||busy;
      if(auto)input.value=compose(name,picked.filter(Boolean));
      const text=input.value.trim();
      const tooLong=input.value.length>1600;
      const empty=!text||text===greeting.trim();
      const reason=st?.error?W.errorText(st.error):buyer&&st?.ok&&st.record?.phone&&!st.record.opted_out&&!st.record.window_open
        ?'אפשר לפתוח טיוטה בוואטסאפ האישי. שליחה דרך 077 זמינה בתוך 24 שעות מתשובת הקונה.'
        :channel(st,auto&&!buyer,picked);
      const blocked=busy||loading||!!unselected||empty||tooLong||missing||!st?.ok||!st.record?.phone||st.record.opted_out;
      personal.disabled=blocked||selectedPhone!==null;
      el('[data-correct]').disabled=loading||busy||!!st?.record?.opted_out;
      el('header bdi').textContent=selectedPhone??b.phone??'';
      api.disabled=blocked||!!reason||!W.enabled();
      refresh.disabled=loading||busy;
      el('[data-close]').disabled=busy;
      el('.bfw-under span').textContent=input.value.length+' / 1600';
      note.textContent=missing?'צריך להוסיף תיאור קצר לכל עסקה שסומנה.':tooLong?'יש לקצר את הנוסח עד 1600 תווים.':
        buyer&&dealsError?'טעינת היסטוריית השליחה נכשלה. אפשר לכתוב הודעה חופשית או לפתוח מחדש.':
        buyer?.freeOnly?'למעקב מתועד לפי עסק יש לבחור במעקבי קונים בכרטיס.':
        buyer&&!hasDeals?'אין עסקים עם תיעוד שליחה בכרטיס הזה. אפשר לכתוב הודעה חופשית.':
        unselected?'בחרו עסק אחד או יותר, או עברו למלל חופשי.':
        dealsError?'טעינת העסקאות נכשלה. אפשר לכתוב הודעה חופשית או לפתוח מחדש.':
        !hasDeals?'אין כרגע עסקאות שהועברו למתווך. אפשר לכתוב הודעה חופשית.':
        auto&&!picked.length?'בלי סימון תישלח שאלה כללית על העסקאות.':'';
      info.textContent=loading?checking:busy?'מכין את ההודעה…':
        (reason||(!W.enabled()?'שליחה דרך 077 אינה פעילה.':'בוואטסאפ האישי ההודעה תיפתח כטיוטה. דרך 077 יידרש אישור לפני השליחה.'))+
        (st?.record?.language==='en'?' ההודעה לנמען תתורגם לאנגלית.':'');
    }
    function switchMode(next,copy){
      if(busy)return;
      if(mode==='free')draft=input.value;
      if(next==='free'){
        if(copy){
          if(draft!==greeting&&draft!==input.value&&!root.confirm('להחליף את הטיוטה החופשית בנוסח המוצג?'))return;
          draft=input.value;
        }
        input.value=draft;
      }
      mode=next;render();
      if(next==='free'){input.focus();input.setSelectionRange(input.value.length,input.value.length)}
    }
    function addDeal(row){
      const biz=row.businesses||{},div=document.createElement('div');
      div.className='bfw-deal';
      div.innerHTML='<label><input type="checkbox"><span></span></label><input type="text" maxlength="75" placeholder="תיאור קצר להודעה">';
      const tick=div.querySelector('[type=checkbox]'),field=div.querySelector('[type=text]');
      const title=[biz.internal_name?.trim()||'עסקה',biz.business_number].filter(Boolean).join(' · ');
      div.querySelector('span').textContent=title+(row.date?' · '+row.date:'');
      field.setAttribute('aria-label','תיאור קצר עבור '+title);
      field.value=estate?row.label:buyer?buyer.description(biz,describe):describe(biz);
      tick.onchange=()=>{render();if(tick.checked&&!field.value.trim())field.focus()};
      field.oninput=render;
      options.push({tick,field,businessId:row.business_id});list.append(div);
    }
    async function status(){
      loading=true;
      try{
        const result=await W.call('status',{record,...(selectedPhone!==null?{phone:selectedPhone,check_phone:true}:{})});
        const number=String(selectedPhone??b.phone).replace(/\D/g,'').replace(/^00/,'').replace(/^0/,'972').replace(/^9720/,'972');
        st=result?.record?.phone===number?result:(result?.error?result:null);
        if(st?.record&&b.whatsapp_opt_out_at&&(!b.whatsapp_opt_in_at||Date.parse(b.whatsapp_opt_out_at)>=Date.parse(b.whatsapp_opt_in_at)))st.record.opted_out=true;
      }catch{st=null}
      loading=false;
    }
    el('[data-close]').onclick=()=>d.close();
    d.oncancel=e=>{if(busy)e.preventDefault()};
    d.onclose=()=>d.remove();
    ready.onclick=()=>switchMode('ready'); free.onclick=()=>switchMode('free');edit.onclick=()=>switchMode('free',true);
    input.oninput=render;
    el('[data-correct]').onclick=async()=>{
      const value=root.prompt('מספר היעד לשליחה זו דרך 077 בלבד',selectedPhone??b.phone??'');
      if(value===null)return;
      const digits=W.normalize077(value);
      if(!digits){info.textContent=W.errorText('bad_phone');return}
      selectedPhone=digits===W.normalize077(b.phone)?null:'+'+digits;
      const p=status();render();await p;render();
    };
    refresh.onclick=async()=>{if(busy||loading)return;const p=status();render();await p;render()};
    async function send(viaApi){
      if(busy||(viaApi?api:personal).disabled)return;
      const text=input.value.trim(),phone=st.record.phone;
      const proactive=!buyer&&viaApi&&!st.record.window_open&&mode==='ready';
      const picks=options.filter(o=>o.tick.checked);
      if(proactive&&text!==message(name,picks.map(o=>o.field.value.trim()))){render();return}
      busy=true;render();
      try{
        const extra=proactive?{...(estate?{code:'estate_transfer'}:{}),business_ids:picks.map(o=>o.businessId),deal_subject:dealSubject(picks.map(o=>o.field.value.trim()))}:{};
        const ok=viaApi?await W.sendPackage(record,proactive?'broker_followup':'text',{text,phone:'+'+phone,...extra}):await root.BSDLanguage.open(phone,text,record);
        if(ok)d.close();
        else if(viaApi)await status();
      }catch{root.alert('לא ניתן לאמת את הפעולה. יש לבדוק את השיחה לפני ניסיון נוסף.')}
      finally{busy=false;if(d.open)render()}
    }
    personal.onclick=()=>send(false);api.onclick=()=>send(true);
    document.body.append(d);d.showModal();
    aside.hidden=true;edit.hidden=true;
    const [rows]=await Promise.all([estate?Promise.resolve(estate):(buyer?buyer.getDeals:getDeals)(b.id).catch(()=>{dealsError=true;return []}),status()]);
    if(!d.open)return;
    rows.forEach(addDeal);
    if(!options.length){mode='free';input.value=draft}
    render();
  }
  root.BSDBrokerFollowup={describe,open:b=>open(b),openEstate:(b,rows)=>open(b,null,rows),openBuyer:(b,options)=>open(b,options)};
})(typeof window==='undefined'?null:window);
