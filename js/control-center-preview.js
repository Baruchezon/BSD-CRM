'use strict';
// Connect360 מרכז בקרה ודוחות - גרסה 2.0 (12.12.2026, ברוך: "תבני אותו").
// רשימה, שורה לכל עסק, כפתורי הדלקה/כיבוי גדולים לכל ערוץ הפצה. כל לחיצה נשמרת מיד
// באותם מקומות שכרטיס העסק שומר בהם, ומסונכרנת אליו (BroadcastChannel 'bsd-business-distribution').
// הורדה מהאתר והורדה מהסוכנים: עם אישור לפני וכפתור "בטל" אחרי.
(function(root){
  const missing='חסר נתונים';
  const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
  const idPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  function dateParts(date){return Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));}
  function dayString(date){const p=dateParts(date);return p.year+'-'+p.month+'-'+p.day;}
  function shiftDay(day,delta){if(!dayPattern.test(day))throw Error('תאריך אינו תקין');const d=new Date(day+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==day)throw Error('תאריך אינו תקין');d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);}
  function midnight(day){shiftDay(day,0);const target=Date.parse(day+'T00:00:00Z');let t=target;for(let i=0;i<4;i++){const p=dateParts(new Date(t));const local=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);t+=target-local;}return new Date(t).toISOString();}
  function bounds(from,to){if(from>to)throw Error('טווח תאריכים אינו תקין');return {start:midnight(from),end:midnight(shiftDay(to,1))};}
  function classify(request){const s=String(request||'').trim().replace(/\s+/g,' ').replace(/[.!?]+$/,'');if(/^(?:תוציא לי את |תן לי את |הצג את )?כל ההתאמות(?: שנוצרו| שבוצעו| שנעשו)?(?: בתקופה| במערכת| במערכת בתקופה)?$/.test(s))return 'matches';if(/^(?:תוציא לי את |תן לי את |הצג את )?כל העסקים(?: החדשים| שנכנסו| שנוספו)?(?: בתקופה)?$/.test(s))return 'businesses';if(/^(?:תוציא לי את |תן לי את |הצג את )?כל הקונים(?: החדשים| שנכנסו| שנוספו)?(?: בתקופה)?$/.test(s))return 'buyers';return null;}
  function phone(value){const s=String(value||'').trim();if(!/^\+?[0-9\s().-]+$/.test(s))return null;let n=s.replace(/\D/g,'');if(n.startsWith('00'))n=n.slice(2);else if(n.startsWith('0'))n='972'+n.slice(1);return /^\d{8,15}$/.test(n)?n:null;}
  function permission(p){return p?.status==='active'&&['admin','manager'].includes(p.role);}
  function textValue(v){return v==null||String(v).trim()===''?missing:String(v);}
  function receipt(r){return r?.receipt_id&&r?.completed_at&&['accepted','verified'].includes(r.state)?r.completed_at:null;}

  // ---------- מצב כל כפתור (פונקציות טהורות, נבדקות ב-tests/control_center_preview.test.mjs) ----------
  const BUTTONS=[
    {key:'website',label:'אתר'},
    {key:'agents',label:'סוכנים'},
    {key:'vip',label:'VIP'},
    {key:'facebook',label:'פייסבוק'},
    {key:'instagram',label:'אינסטגרם'},
    {key:'whatsapp',label:'וואטסאפ'},
    {key:'email_alerts',label:'דיוור'}
  ];
  const CHANNEL_KEYS=['vip','facebook','instagram','whatsapp','email_alerts'];
  // ערוצים שמישהו צריך לבצע ידנית (אדם / בוט). בלי אישור ביצוע הם "ממתין", לא "בוצע".
  const MANUAL_CHANNELS=['facebook','instagram','whatsapp'];
  const LABELS={website:'אתר',agents:'סוכנים',vip:'VIP',facebook:'פייסבוק',instagram:'אינסטגרם',whatsapp:'וואטסאפ',email_alerts:'דיוור לבעל העסק',portal:'פורטל'};

  function agreementState(status){
    if(status==='יש הסכם חתום')return {cls:'on',text:'הסכם חתום'};
    if(status==='נשלח הסכם לחתימה')return {cls:'wait',text:'הסכם נשלח לחתימה'};
    return {cls:'off',text:'אין הסכם'};
  }
  // אותו תנאי שכרטיס העסק משתמש בו כדי לדעת אם העסק באמת מוצג באתר.
  function websiteBlockers(b){
    const out=[];
    if(!(b.anon_card_active||b.public_listing_use_generic_copy))out.push('אין כרטיס אנונימי פעיל');
    if(b.listing_status&&b.listing_status!=='active')out.push('העסק לא במצב פעיל');
    if(b.is_archived)out.push('העסק בארכיון');
    if(b.crm_stage)out.push('העסק עדיין בשלב ליד');
    return out;
  }
  function buttonState(key,b,row){
    if(key==='website'){
      if(b.public_listing_active!==true)return {state:'off',text:'כבוי'};
      const why=websiteBlockers(b);
      return why.length?{state:'wait',text:'מסומן, לא מוצג',why:why.join(', ')}:{state:'on',text:'באתר'};
    }
    if(key==='agents'){
      if(b.distribution_status==='all_authorized')return {state:'on',text:'כל הסוכנים'};
      if(b.distribution_status==='selective')return {state:'partial',text:'חלק מהסוכנים'};
      return {state:'off',text:'כבוי'};
    }
    if(!row){
      // VIP בלי שורה: הדיוור האוטומטי ל-VIP כן שולח את העסק (כמו לפני), ולכן מוצג כפעיל.
      return key==='vip'?{state:'on',text:'פעיל'}:{state:'off',text:'כבוי'};
    }
    if(row.enabled!==true)return {state:'off',text:'כבוי'};
    if(MANUAL_CHANNELS.includes(key))return row.handled_at?{state:'on',text:'בוצע'}:{state:'wait',text:'ממתין לאישור'};
    return {state:'on',text:'פעיל'};
  }
  function isOn(key,b,row){return buttonState(key,b,row).state!=='off';}
  function portalState(account){
    if(!account)return {state:'off',text:'אין פורטל'};
    if(account.status==='active')return {state:'on',text:'פעיל'};
    return {state:'off',text:account.status==='blocked'?'חסום':'לא פעיל'};
  }
  function activeCount(b,rows){return BUTTONS.filter(x=>isOn(x.key,b,rows?.[x.key])).length;}
  function eventText(e){
    const label=LABELS[e.channel]||e.channel;
    if(e.channel==='agents'&&e.mode==='selective')return label+': חלק מהסוכנים';
    return label+': '+(e.enabled?'הופעל':'כובה');
  }
  const core={dayString,shiftDay,bounds,classify,phone,permission,textValue,receipt,agreementState,websiteBlockers,buttonState,portalState,activeCount,eventText,BUTTONS};
  if(typeof module==='object'&&module.exports)module.exports=core;
  if(!root?.document)return;

  // ---------- דפדפן ----------
  const d=root.document,$=id=>d.getElementById(id),db=()=>root.supabaseClient;
  const STATE_KEY='cc-control-center-place';
  const broadcast=typeof BroadcastChannel==='function'?new BroadcastChannel('bsd-business-distribution'):null;
  let businessRows=[],channels=new Map(),portals=null,reports=null,history=[],currentPrintable=false,loading=false,actor='',busy=new Set(),restored=false,undoTimer=null,undoAction=null;
  function el(tag,value,cls){const x=d.createElement(tag);if(value!==undefined)x.textContent=String(value);if(cls)x.className=cls;return x;}
  function link(label,href){const a=el('a',label);a.href=href;return a;}
  function button(label,handler){const b=el('button',label);b.type='button';b.addEventListener('click',handler);return b;}
  function cardLink(name,table,id){return idPattern.test(id||'')?link(textValue(name),table+'?open='+encodeURIComponent(id)):el('span',textValue(name));}
  function when(v){if(!v||!Number.isFinite(Date.parse(v)))return missing;return new Intl.DateTimeFormat('he-IL',{timeZone:'Asia/Jerusalem',dateStyle:'short',timeStyle:'short'}).format(new Date(v));}
  async function readAll(factory){const result=[];for(let i=0;i<10000;i+=200){const {data,error}=await factory().range(i,i+199);if(error||!Array.isArray(data))throw Error('לא ניתן לקרוא את הנתונים');result.push(...data);if(data.length<200)return result;}throw Error('הדוח גדול מדי; יש לצמצם את הטווח');}
  async function optional(factory){try{return await readAll(factory);}catch(_){return null;}}
  async function staff(){
    const {data,error}=await db().auth.getUser();
    if(error||!data?.user?.id)throw Error('נדרשת התחברות מחדש');
    const p=await db().from('profiles').select('role,status,full_name,email').eq('id',data.user.id).single();
    if(p.error||!permission(p.data))throw Error('אין הרשאת מנהל');
    actor=(p.data.full_name||p.data.email||'').trim();
  }
  const listFields='id,internal_name,agreement_status,public_listing_active,anon_card_active,public_listing_use_generic_copy,listing_status,crm_stage,distribution_status,anon_display_name,anon_summary,is_archived,updated_at,created_at';
  const businessFields='id,internal_name,owner_name,owner_phone,field,city,created_at,agreement_status,public_listing_active,distribution_status,is_archived,is_test';
  const buyerFields='id,full_name,phone,current_business_info,requested_field,last_call_at,meeting_summary,agreement_status,created_at';

  // ---------- מקום במסך: חיפוש וגלילה נשמרים וחוזרים אחרי רענון / חזרה מכרטיס ----------
  function savePlace(){try{sessionStorage.setItem(STATE_KEY,JSON.stringify({q:$('ccSearch').value,y:Math.round(root.scrollY||0)}));}catch(_){}}
  function readPlace(){try{return JSON.parse(sessionStorage.getItem(STATE_KEY)||'null');}catch(_){return null;}}

  // ---------- ציור ----------
  function stateButton(b,def){
    const row=channels.get(b.id)?.[def.key];
    const s=buttonState(def.key,b,row);
    const on=s.state!=='off';
    const btn=el('button',undefined,'cc-toggle cc-'+s.state);
    btn.type='button';
    btn.dataset.key=def.key;
    btn.setAttribute('aria-pressed',on?'true':'false');
    const mark=s.state==='on'?'✓ ':s.state==='wait'?'⏳ ':s.state==='partial'?'◐ ':'';
    btn.append(el('span',def.label,'cc-toggle-label'),el('span',mark+s.text,'cc-toggle-state'));
    btn.title=def.label+': '+s.text+(s.why?' ('+s.why+')':'')+(on?'. לחיצה תכבה':'. לחיצה תדליק');
    btn.setAttribute('aria-label',btn.title);
    if(busy.has(b.id))btn.disabled=true;
    if(def.key==='agents'&&s.state==='partial'){
      // הרשאות אישיות לסוכנים מנוהלות רק בכרטיס העסק.
      btn.title=def.label+': חלק מהסוכנים. ניהול ההרשאות בכרטיס העסק';
      btn.setAttribute('aria-label',btn.title);
      btn.addEventListener('click',()=>{savePlace();root.location.href='businesses.html?open='+encodeURIComponent(b.id);});
    }else btn.addEventListener('click',()=>void toggle(b.id,def.key));
    return btn;
  }
  function portalChip(b){
    const s=portalState(portals?.find(x=>x.business_id===b.id));
    const a=el('a',undefined,'cc-toggle cc-portal cc-'+s.state);
    a.href='businesses.html?open='+encodeURIComponent(b.id);
    a.append(el('span','פורטל','cc-toggle-label'),el('span',(s.state==='on'?'✓ ':'')+s.text,'cc-toggle-state'));
    a.title='פורטל בעל העסק: '+s.text+'. מנוהל בכרטיס העסק';
    a.addEventListener('click',savePlace);
    return a;
  }
  function notes(b){
    const out=[];const rows=channels.get(b.id)||{};
    const web=buttonState('website',b,null);
    if(web.state==='wait')out.push('אתר: מסומן לפרסום אבל לא מוצג באתר, כי '+web.why+'.');
    const waiting=MANUAL_CHANNELS.filter(k=>k!=='whatsapp'&&buttonState(k,b,rows[k]).state==='wait').map(k=>LABELS[k]);
    if(waiting.length)out.push(waiting.join(' ו')+': סומן לפרסום, עוד אין אישור שהפרסום בוצע.');
    if(rows.whatsapp?.enabled===true)out.push('וואטסאפ: הסימון נשמר, שליחת וואטסאפ עסקי עוד לא מחוברת במערכת.');
    return out;
  }
  function rowItem(b){
    const li=el('li',undefined,'cc-row');li.dataset.id=b.id;
    const head=el('div',undefined,'cc-row-head');
    const name=cardLink(b.internal_name,'businesses.html',b.id);name.classList.add('cc-name');name.addEventListener('click',savePlace);
    const ag=agreementState(b.agreement_status);
    const count=activeCount(b,channels.get(b.id));
    head.append(name,el('span',ag.text,'cc-badge cc-'+ag.cls),el('span',count+' מתוך '+BUTTONS.length+' פעילים','cc-count'));
    const hist=button('היסטוריה',()=>void showBusinessHistory(b));hist.className='cc-history';
    head.append(hist);
    const grid=el('div',undefined,'cc-buttons');grid.setAttribute('role','group');grid.setAttribute('aria-label','ערוצי הפצה של '+textValue(b.internal_name));
    for(const def of BUTTONS)grid.append(stateButton(b,def));
    grid.append(portalChip(b));
    li.append(head,grid);
    const n=notes(b);
    if(n.length){const box=el('div',undefined,'cc-notes');for(const t of n)box.append(el('p',t));li.append(box);}
    const err=channels.get(b.id)?.__error;
    if(err)li.append(el('p',err,'cc-row-error'));
    return li;
  }
  function filtered(){const q=$('ccSearch').value.trim().toLowerCase();return businessRows.filter(b=>String(b.internal_name||'').toLowerCase().includes(q));}
  function draw(){
    const list=$('ccList');list.replaceChildren();
    const rows=filtered();
    for(const b of rows)list.append(rowItem(b));
    if(!rows.length)list.append(el('li','לא נמצאו עסקים','cc-empty'));
  }
  function redrawOne(id,focusKey){
    const old=$('ccList').querySelector('li[data-id="'+id+'"]');const b=businessRows.find(x=>x.id===id);
    if(!old||!b)return;const fresh=rowItem(b);old.replaceWith(fresh);
    if(focusKey)fresh.querySelector('[data-key="'+focusKey+'"]')?.focus({preventScroll:true});
  }
  async function loadChannels(id){
    const {data,error}=await db().rpc('business_distribution_list',{p_business_id:id});
    if(error||!Array.isArray(data))throw Error('לא ניתן לקרוא את ערוצי ההפצה');
    channels.set(id,Object.fromEntries(data.map(x=>[x.channel,x])));
  }
  async function reloadOne(id,focusKey){
    const r=await db().from('businesses').select(listFields).eq('id',id).maybeSingle();
    if(r.error)throw Error('לא ניתן לקרוא את העסק');
    const i=businessRows.findIndex(x=>x.id===id);
    if(!r.data||r.data.is_archived){if(i>=0){businessRows.splice(i,1);$('ccList').querySelector('li[data-id="'+id+'"]')?.remove();}return;}
    if(i>=0)businessRows[i]=r.data;else return;
    await loadChannels(id);
    redrawOne(id,focusKey);
  }
  async function refresh(quiet){
    if(loading)return;loading=true;$('ccReload').disabled=true;if(!quiet)$('ccLoadStatus').textContent='טוען נתוני אמת…';
    try{
      await staff();
      const a=await Promise.all([
        readAll(()=>db().from('businesses').select(listFields).eq('is_archived',false).eq('is_test',false).order('internal_name').order('id')),
        optional(()=>db().from('seller_portal_accounts').select('business_id,status').order('business_id')),
        optional(()=>db().from('marketing_report_runs').select('id,business_id,period_to,pdf_status,portal_status,last_verified_at').order('id'))
      ]);
      [businessRows,portals,reports]=a;
      const next=new Map();
      for(let i=0;i<businessRows.length;i+=8){
        await Promise.all(businessRows.slice(i,i+8).map(async b=>{
          try{const {data,error}=await db().rpc('business_distribution_list',{p_business_id:b.id});if(!error&&Array.isArray(data))next.set(b.id,Object.fromEntries(data.map(x=>[x.channel,x])));else next.set(b.id,{__error:'לא ניתן לקרוא את ערוצי ההפצה של העסק הזה.'});}
          catch(_){next.set(b.id,{__error:'לא ניתן לקרוא את ערוצי ההפצה של העסק הזה.'});}
        }));
      }
      channels=next;
      const selected=$('ccBusiness').value;$('ccBusiness').replaceChildren(el('option','כל העסקים'));$('ccBusiness').firstChild.value='';
      for(const b of businessRows){const o=el('option',textValue(b.internal_name));o.value=b.id;$('ccBusiness').append(o);}
      if(businessRows.some(b=>b.id===selected))$('ccBusiness').value=selected;
      const y=root.scrollY;
      draw();
      if(!restored){restored=true;const place=readPlace();if(place&&Number.isFinite(place.y))root.scrollTo(0,place.y);}
      else root.scrollTo(0,y);
      $('ccLoadStatus').textContent=businessRows.length+' עסקים · עודכן '+when(new Date().toISOString());
    }catch(e){if(!quiet){businessRows=[];channels.clear();$('ccList').replaceChildren();}$('ccLoadStatus').textContent=e.message||'הטעינה נכשלה';}
    finally{loading=false;$('ccReload').disabled=false;}
  }

  // ---------- אישור לפני / ביטול אחרי ----------
  function confirmBox(title,text,yes){
    return new Promise(resolve=>{
      const dlg=$('ccConfirm');$('ccConfirmTitle').textContent=title;$('ccConfirmText').textContent=text;$('ccConfirmYes').textContent=yes;
      const done=v=>{dlg.close();$('ccConfirmYes').onclick=null;$('ccConfirmNo').onclick=null;dlg.oncancel=null;resolve(v);};
      $('ccConfirmYes').onclick=()=>done(true);$('ccConfirmNo').onclick=()=>done(false);dlg.oncancel=e=>{e.preventDefault();done(false);};
      dlg.showModal();$('ccConfirmNo').focus();
    });
  }
  function toast(text,undo){
    clearTimeout(undoTimer);undoAction=undo||null;
    $('ccToastText').textContent=text;$('ccUndo').hidden=!undo;$('ccToast').hidden=false;
    undoTimer=setTimeout(()=>{$('ccToast').hidden=true;undoAction=null;},undo?12000:6000);
  }
  function notify(id){
    if(broadcast)broadcast.postMessage(id);
    try{localStorage.setItem('bsd-distribution-change',JSON.stringify({id,at:Date.now()}));}catch(_){}
  }
  async function siteAction(id,action){
    const {data,error}=await db().functions.invoke('site-publication-content',{body:{business_id:id,action}});
    if(error){let details=null;try{details=await error.context?.json?.();}catch(_){}throw Error(details?.issues?.join(' · ')||details?.error||'השרת לא אישר את הפעולה');}
    return data||{};
  }
  async function freshBusiness(id){
    const r=await db().from('businesses').select(listFields).eq('id',id).single();
    if(r.error||!r.data)throw Error('לא ניתן לקרוא את העסק');
    if(r.data.is_archived)throw Error('העסק הועבר לארכיון');
    return r.data;
  }
  async function patchBusiness(fresh,patch){
    let q=db().from('businesses').update(patch).eq('id',fresh.id).eq('is_archived',false);
    q=fresh.updated_at==null?q.is('updated_at',null):q.eq('updated_at',fresh.updated_at);
    const r=await q.select('id').maybeSingle();
    if(r.error)throw Error(r.error.code==='23514'?'יש לתקן את התקציר האנונימי בכרטיס העסק לפני ההפצה.':'השמירה נכשלה. אפשר לנסות שוב.');
    if(!r.data)throw Error('כרטיס העסק השתנה בזמן השמירה. רעננתי, אפשר ללחוץ שוב.');
  }
  async function setWebsite(id,want){
    const fresh=await freshBusiness(id);
    if(want){
      if(fresh.public_listing_active)return '';
      const res=await siteAction(id,'activate');
      if(!res.published)throw Error('השרת לא אישר את הפרסום באתר');
      return res.refresh==='workflow_queued'?'האתר מתעדכן עכשיו.':'העסק יופיע באתר בעדכון האתר הקרוב.';
    }
    if(fresh.public_listing_active)await patchBusiness(fresh,{public_listing_active:false});
    try{const res=await siteAction(id,'deactivate');return res.refresh==='workflow_queued'?'האתר מתעדכן עכשיו.':'העסק יירד מהאתר בעדכון האתר הקרוב.';}
    catch(_){return 'הסימון כובה. העסק יירד מהאתר בעדכון האתר הקרוב.';}
  }
  async function setAgents(id,mode){
    const fresh=await freshBusiness(id);
    if(fresh.distribution_status===mode)return;
    const patch={distribution_status:mode};
    if(mode==='all_authorized'){
      if(!String(fresh.anon_display_name||'').trim()&&!String(fresh.anon_summary||'').trim())throw Error('אין עדיין שם תצוגה או תקציר אנונימי בכרטיס העסק. יש להכין אותם לפני הפצה לסוכנים.');
      if(!fresh.anon_card_active)patch.anon_card_active=true;
    }
    await patchBusiness(fresh,patch);
  }
  async function setChannel(id,key,want){
    const r=await db().rpc('business_distribution_set',{p_business_id:id,p_channel:key,p_enabled:want,p_actor:actor});
    if(r.error)throw Error('שמירת '+LABELS[key]+' נכשלה. אפשר לנסות שוב.');
  }
  async function run(id,key,work){
    busy.add(id);redrawOne(id,key);
    try{const msg=await work();await reloadOne(id,key);notify(id);return msg;}
    catch(e){busy.delete(id);try{await reloadOne(id,key);}catch(_){redrawOne(id,key);}toast(e.message||'הפעולה נכשלה');throw e;}
    finally{busy.delete(id);redrawOne(id,key);}
  }
  async function toggle(id,key){
    if(busy.has(id))return;
    const b=businessRows.find(x=>x.id===id);if(!b)return;
    const name=textValue(b.internal_name);
    const on=isOn(key,b,channels.get(id)?.[key]);
    try{
      if(key==='website'){
        if(on){
          if(!await confirmBox('להוריד את '+name+' מהאתר?','העסק יוסר מאתר BSD. אפשר להחזיר אותו מיד בכפתור "בטל" או בלחיצה נוספת.','כן, להוריד מהאתר'))return;
          const msg=await run(id,key,()=>setWebsite(id,false));
          toast(name+' הורד מהאתר. '+msg,()=>run(id,key,()=>setWebsite(id,true)).then(m=>toast(name+' חזר לאתר. '+m)).catch(()=>{}));
        }else{
          if(!await confirmBox('לפרסם את '+name+' באתר?','העסק יפורסם באתר BSD עם הכרטיס האנונימי שלו.','כן, לפרסם באתר'))return;
          const msg=await run(id,key,()=>setWebsite(id,true));
          toast(name+' פורסם באתר. '+msg,()=>run(id,key,()=>setWebsite(id,false)).then(m=>toast(name+' הורד מהאתר. '+m)).catch(()=>{}));
        }
        return;
      }
      if(key==='agents'){
        const before=b.distribution_status||'not_distributed';
        if(on){
          if(!await confirmBox('להוריד את '+name+' מהסוכנים?','הסוכנים המורשים לא יראו יותר את העסק. אפשר להחזיר בכפתור "בטל".','כן, להוריד מהסוכנים'))return;
          await run(id,key,()=>setAgents(id,'not_distributed'));
          toast(name+' הורד מהסוכנים.',()=>run(id,key,()=>setAgents(id,before)).then(()=>toast(name+' חזר לסוכנים.')).catch(()=>{}));
        }else{
          if(!await confirmBox('להפיץ את '+name+' לכל הסוכנים המורשים?','הסוכנים יראו את הכרטיס האנונימי של העסק.','כן, להפיץ לסוכנים'))return;
          await run(id,key,()=>setAgents(id,'all_authorized'));
          toast(name+' הופץ לכל הסוכנים.',()=>run(id,key,()=>setAgents(id,before)).then(()=>toast(name+' הורד מהסוכנים.')).catch(()=>{}));
        }
        return;
      }
      if(CHANNEL_KEYS.includes(key)){
        const want=!on;
        await run(id,key,()=>setChannel(id,key,want));
        toast(LABELS[key]+' '+(want?'הודלק':'כובה')+' עבור '+name+'.',()=>run(id,key,()=>setChannel(id,key,!want)).then(()=>toast(LABELS[key]+' חזר כמו שהיה.')).catch(()=>{}));
      }
    }catch(_){/* ההודעה כבר הוצגה */}
  }

  // ---------- היסטוריה לכל עסק: דוחות + כל הדלקה וכיבוי, עם תאריך ומי ----------
  function modal(title,printable=false){$('ccDialogTitle').textContent=title;$('ccDialogBody').replaceChildren();currentPrintable=printable;$('ccPrint').hidden=!printable;if(!$('ccDialog').open)$('ccDialog').showModal();return $('ccDialogBody');}
  async function showBusinessHistory(b){
    const host=modal('היסטוריה | '+textValue(b.internal_name));
    host.append(el('h3','הדלקות וכיבויים'));
    const status=el('p','טוען…');host.append(status);
    const rr=(reports||[]).filter(r=>r.business_id===b.id).sort((a,c)=>String(c.period_to).localeCompare(String(a.period_to)));
    const repTitle=el('h3','דוחות שיווק');const repBox=el('div');
    if(!rr.length)repBox.append(el('p','אין דוחות שיווק לעסק הזה.'));
    for(const r of rr)repBox.append(el('p',r.period_to+' · '+(r.portal_status==='uploaded_verified'?'הועלה לפורטל ואומת':'העלאה לפורטל לא אומתה'),'cc-event'));
    host.append(repTitle,repBox,link('פתח את כרטיס העסק','businesses.html?open='+encodeURIComponent(b.id)));
    try{
      const {data,error}=await db().rpc('control_center_business_history',{p_business_id:b.id});
      if(error||!Array.isArray(data))throw Error();
      const box=el('div');
      if(!data.length)box.append(el('p','אין עדיין שינויים מתועדים.'));
      for(const e of data){const p=el('p',undefined,'cc-event');p.append(el('strong',when(e.at)),d.createTextNode(' · '+eventText(e)+' · '+textValue(e.actor)));box.append(p);}
      status.replaceWith(box);
    }catch(_){status.textContent='לא ניתן לקרוא את יומן השינויים כרגע.';}
  }

  // ---------- מחולל דוחות (ללא שינוי מהותי) ----------
  function addLine(host,label,value){host.append(el('p',label+': '+textValue(value)));}
  function contacts(host,name,tel){addLine(host,'איש קשר',name);addLine(host,'טלפון',tel);const n=phone(tel);if(n){const a=el('div',undefined,'cc-actions');a.append(link('חיוג','tel:+'+n),link('וואטסאפ','https://wa.me/'+n));a.lastChild.target='_blank';a.lastChild.rel='noopener noreferrer';host.append(a);}}
  function buyerDetail(card,b){contacts(card,b?.full_name,b?.phone);addLine(card,'רקע עסקי',b?.current_business_info);addLine(card,'תחום מבוקש',b?.requested_field);addLine(card,'תאריך שיחה מתועד',b?.last_call_at?when(b.last_call_at):null);addLine(card,'סיכום פגישה בכרטיס',b?.meeting_summary);addLine(card,'הסכם',b?.agreement_status);}
  function businessDetail(card,b){contacts(card,b?.owner_name,b?.owner_phone);addLine(card,'תחום',b?.field);addLine(card,'עיר',b?.city);addLine(card,'הסכם',b?.agreement_status);}
  async function mapRecords(table,fields,ids){const map=new Map();const unique=[...new Set(ids.filter(id=>idPattern.test(id||'')))];for(let i=0;i<unique.length;i+=60){const data=await readAll(()=>db().from(table).select(fields).in('id',unique.slice(i,i+60)).order('id'));for(const row of data)map.set(row.id,row);}return map;}
  async function generate(){const request=$('ccRequest').value,kind=classify(request),from=$('ccFrom').value,to=$('ccTo').value,bid=$('ccBusiness').value;if(!kind){$('ccReportStatus').textContent='בקשה זו עדיין אינה נתמכת. בחר אחת משלוש הדוגמאות או כתוב בקשה זהה בשפה חופשית.';return;}if(bid&&kind!=='matches'){$('ccReportStatus').textContent='בחירת עסק מסוים זמינה לדוח התאמות בלבד.';return;}let range;try{range=bounds(from,to);}catch(e){$('ccReportStatus').textContent=e.message;return;}$('ccGenerate').disabled=true;$('ccReportStatus').textContent='מפיק דוח מנתוני אמת…';try{await staff();let data,buyers=new Map(),businesses=new Map();if(kind==='matches'){data=await readAll(()=>{let q=db().from('matches').select('id,buyer_id,business_id,counterparty_type,created_at,status,match_source,material_type,material_sent_at,vip_email_sent_at,meeting_summary,last_action,last_action_at,next_action,notes').eq('counterparty_type','buyer').gte('created_at',range.start).lt('created_at',range.end);if(bid)q=q.eq('business_id',bid);return q.order('created_at',{ascending:false}).order('id');});[buyers,businesses]=await Promise.all([mapRecords('leads',buyerFields,data.map(x=>x.buyer_id)),mapRecords('businesses',businessFields,data.map(x=>x.business_id))]);}else{data=await readAll(()=>{let q=db().from(kind==='businesses'?'businesses':'leads').select(kind==='businesses'?businessFields:buyerFields).eq('is_archived',false).eq('is_test',false).gte('created_at',range.start).lt('created_at',range.end);if(kind==='buyers')q=q.eq('type','buyer');return q.order('created_at',{ascending:false}).order('id');});}
  const host=modal(kind==='matches'?'דוח התאמות':kind==='businesses'?'דוח עסקים חדשים':'דוח קונים חדשים',true);host.append(el('p',from+' עד '+to+' | '+data.length+' רשומות'));if(kind==='matches')host.append(el('p','לפי תאריך יצירת ההתאמה. התאמה שנוצרה אינה בהכרח הפניה שבוצעה; מוצגים סטטוס ואסמכתאות מתוך הכרטיס.'));
  for(const r of data){const card=el('article',undefined,'cc-result'),h=el('h3');if(kind==='matches'){const b=buyers.get(r.buyer_id),biz=businesses.get(r.business_id);h.append(cardLink(b?.full_name,'leads.html',r.buyer_id),d.createTextNode(' | '),cardLink(biz?.internal_name,'businesses.html',r.business_id));card.append(h);buyerDetail(card,b);addLine(card,'איש קשר בעסק',biz?.owner_name);addLine(card,'טלפון העסק',biz?.owner_phone);const n=phone(biz?.owner_phone);if(n){const a=el('div',undefined,'cc-actions');a.append(link('חיוג לעסק','tel:+'+n),link('וואטסאפ לעסק','https://wa.me/'+n));card.append(a);}addLine(card,'נוצרה',when(r.created_at));addLine(card,'סטטוס',r.status);addLine(card,'מקור התאמה',r.match_source);addLine(card,'חומר שנשלח',r.material_sent_at?(textValue(r.material_type)+' | '+when(r.material_sent_at)):null);addLine(card,'דיוור VIP מתועד',r.vip_email_sent_at?when(r.vip_email_sent_at):null);addLine(card,'פעולה אחרונה',r.last_action);addLine(card,'תאריך פעולה אחרונה',r.last_action_at?when(r.last_action_at):null);addLine(card,'סיכום פגישה בהתאמה',r.meeting_summary);addLine(card,'הערות מתועדות',r.notes);addLine(card,'פעולה הבאה',r.next_action);card.append(link('פתח במרכז ההתאמות','matches-workspace.html'));}else if(kind==='businesses'){h.append(cardLink(r.internal_name,'businesses.html',r.id));card.append(h);businessDetail(card,r);addLine(card,'נכנס למערכת',when(r.created_at));}else{h.append(cardLink(r.full_name,'leads.html',r.id));card.append(h);buyerDetail(card,r);addLine(card,'נכנס למערכת',when(r.created_at));}host.append(card);}history.unshift({request,kind,from,to,bid,at:new Date().toISOString()});history=history.slice(0,30);$('ccReportStatus').textContent='הדוח הופק.';}catch(e){$('ccReportStatus').textContent=e.message||'הפקת הדוח נכשלה';}finally{$('ccGenerate').disabled=false;}}
  function showHistory(){const host=modal('היסטוריית דוחות');host.append(el('p','היסטוריה לחלון הנוכחי בלבד.'));if(!history.length)host.append(el('p','אין דוחות בחלון זה.'));for(const r of history){const p=el('div',undefined,'cc-result');p.append(el('p',r.request+' | '+r.from+' עד '+r.to),button('טען להפקה מחדש',()=>{$('ccRequest').value=r.request;$('ccFrom').value=r.from;$('ccTo').value=r.to;$('ccBusiness').value=r.bid;$('ccDialog').close();$('ccRequest').focus();}));host.append(p);}}

  async function init(){
    try{
      await staff();$('ccAuth').hidden=true;$('ccContent').hidden=false;
      const place=readPlace();if(place?.q)$('ccSearch').value=place.q;
      const today=dayString(new Date());$('ccTo').value=today;$('ccFrom').value=shiftDay(today,-2);
      $('ccSearch').addEventListener('input',()=>{draw();savePlace();});
      $('ccReload').addEventListener('click',()=>void refresh());
      $('ccReportForm').addEventListener('submit',e=>{e.preventDefault();void generate();});
      $('ccClose').addEventListener('click',()=>$('ccDialog').close());
      $('ccPrint').addEventListener('click',()=>{if(currentPrintable)root.print();});
      $('ccHistory').addEventListener('click',showHistory);
      $('ccUndo').addEventListener('click',()=>{const u=undoAction;undoAction=null;clearTimeout(undoTimer);$('ccToast').hidden=true;if(u)u();});
      d.querySelectorAll('[data-prompt]').forEach(b=>b.addEventListener('click',()=>{$('ccRequest').value=b.dataset.prompt;}));
      let scrollT=null;root.addEventListener('scroll',()=>{clearTimeout(scrollT);scrollT=setTimeout(savePlace,200);},{passive:true});
      root.addEventListener('pagehide',savePlace);
      // סנכרון עם כרטיס העסק ומסך ההפצה (אותו דפדפן מיד; מכשיר אחר בחזרה ללשונית).
      if(broadcast)broadcast.addEventListener('message',e=>{if(idPattern.test(e.data||'')&&!busy.has(e.data))reloadOne(e.data).catch(()=>{});});
      root.addEventListener('storage',e=>{if(e.key!=='bsd-distribution-change'||!e.newValue)return;try{const m=JSON.parse(e.newValue);if(idPattern.test(m.id||'')&&!busy.has(m.id))reloadOne(m.id).catch(()=>{});}catch(_){}});
      let lastQuiet=Date.now();
      d.addEventListener('visibilitychange',()=>{if(!d.hidden&&Date.now()-lastQuiet>15000&&!busy.size){lastQuiet=Date.now();void refresh(true);}});
      await refresh();
    }catch(e){$('ccAuth').textContent=e.message||'לא ניתן לאמת הרשאות';$('ccAuth').append(d.createTextNode(' '),link('חזרה להתחברות','login.html'));}
  }
  d.addEventListener('DOMContentLoaded',init,{once:true});
})(typeof window==='object'?window:null);
