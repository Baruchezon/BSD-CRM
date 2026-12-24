'use strict';
// Connect360 מרכז בקרה ודוחות - גרסה 2.0 (12.12.2026, ברוך: "תבני אותו").
// רשימה, שורה לכל עסק, כפתורי הדלקה/כיבוי גדולים לכל ערוץ הפצה. כל לחיצה נשמרת מיד
// באותם מקומות שכרטיס העסק שומר בהם, ומסונכרנת אליו (BroadcastChannel 'bsd-business-distribution').
// גרסה 3.0: לחיצה מבצעת מיד, בלי חלון אישור. גרסה 4.0: מצב פורטל אמיתי ופתיחת פורטל מהמסך.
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
    {key:'agents',label:'סוכנים מורשים'},
    {key:'vip',label:'VIP'},
    {key:'facebook',label:'פייסבוק'},
    {key:'instagram',label:'אינסטגרם'},
    {key:'whatsapp',label:'וואטסאפ'},
    {key:'email_alerts',label:'דיוור'},
    // 14.12.2026 (ברוך): כפתור תשיעי. דולק = כל יום חמישי מופק דוח פרסום מעודכן (פרסומים + התאמות),
    // עותק נשמר בתיקיית "דוחות פרסום" של העסק בדרייב ועותק נשלח במייל לבעל העסק. כבוי כברירת מחדל.
    {key:'ad_report',label:'יצירה והפצת דוח פרסום'}
  ];
  const CHANNEL_KEYS=['vip','facebook','instagram','whatsapp','email_alerts','ad_report'];
  // ערוצים שמישהו צריך לבצע ידנית (אדם / בוט). בלי אישור ביצוע הם "ממתין", לא "בוצע".
  const LABELS={website:'אתר',agents:'סוכנים מורשים',vip:'VIP',facebook:'פייסבוק',instagram:'אינסטגרם',whatsapp:'וואטסאפ',email_alerts:'דיוור לבעל העסק',ad_report:'יצירה והפצת דוח פרסום',portal:'פורטל'};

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
      // 6.0: "כל הסוכנים" היה שגוי. all_authorized = כל הסוכנים המורשים (תפקיד agent_authorized) רואים אנונימי;
      // הרשאה אישית לסוכן גוברת עליה (ללא גישה / אנונימי / מלאה), לפי get_business_access_level.
      const n=Number(row?.grants||0);
      if(b.distribution_status==='all_authorized')return {state:'on',text:n?'כל המורשים +'+n:'כל המורשים'};
      if(b.distribution_status==='selective'||n>0)return {state:'partial',text:'נבחרים: '+n};
      return {state:'off',text:'כבוי'};
    }
    // 12.12.2026 (ברוך): שיקוף מלא של ההפצה בכרטיס העסק. מסומן וי בכרטיס = פעיל כאן, לא מסומן = כבוי.
    // אותו תנאי בדיוק כמו בכרטיס (distributionChannelCheckbox: enabled===true), לכל ערוץ כולל VIP ופייסבוק.
    if(key==='ad_report')return row?.enabled===true?{state:'on',text:'כל יום חמישי'}:{state:'off',text:'כבוי'};
    if(row?.enabled===true)return {state:'on',text:'פעיל'};
    return {state:'off',text:'כבוי'};
  }
  function isOn(key,b,row){return buttonState(key,b,row).state!=='off';}
  // 12.12.2026 (ברוך): מצב הפורטל נקרא מאותו מקור שכרטיס העסק ומסך ניהול הפורטל קוראים (seller-portal-api).
  // אם הרשימה לא נטענה מוצג "לא נטען" ולא "אין פורטל", כדי לא להציג מידע שגוי.
  function portalState(account,known=true){
    if(!known)return {state:'off',text:'לא נטען'};
    if(!account||account.status==='deleted')return {state:'off',text:'אין פורטל'};
    if(account.status==='active')return account.pending?{state:'wait',text:'ממתין לסיסמה'}:{state:'on',text:'פעיל'};
    return {state:'off',text:account.status==='archived'?'חסום (ארכיון)':'חסום'};
  }
  function activeCount(b,rows){return BUTTONS.filter(x=>isOn(x.key,b,rows?.[x.key])).length;}
  function eventText(e){
    const label=LABELS[e.channel]||e.channel;
    if(e.channel==='agents'&&e.mode==='selective')return label+': סוכנים נבחרים';
    return label+': '+(e.enabled?'הופעל':'כובה');
  }
  const core={dayString,shiftDay,bounds,classify,phone,permission,textValue,receipt,agreementState,websiteBlockers,buttonState,portalState,activeCount,eventText,BUTTONS};
  if(typeof module==='object'&&module.exports)module.exports=core;
  if(!root?.document)return;

  // ---------- דפדפן ----------
  const d=root.document,$=id=>d.getElementById(id),db=()=>root.supabaseClient;
  const STATE_KEY='cc-control-center-place';
  let agreementRows=[],visibility=new Map(),agreementLoaded=false,visibilityBusy=false;
  const visibleKey=(table,id)=>table+':'+id;
  const hiddenOnly=()=>$('ccShowHidden').checked;
  const isHidden=(table,id)=>visibility.get(visibleKey(table,id))===true;
  const broadcast=typeof BroadcastChannel==='function'?new BroadcastChannel('bsd-business-distribution'):null;
  let businessRows=[],channels=new Map(),grantCounts=new Map(),actorId=null,portals=null,reports=null,history=[],currentPrintable=false,loading=false,actor='',busy=new Set(),restored=false,undoTimer=null;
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
    try { root.BSDNavigation?.setProfile(p.data); } catch (_) {} // navigation only
    actor=(p.data.full_name||p.data.email||'').trim();actorId=data.user.id;
  }
  const listFields='id,internal_name,agreement_status,public_listing_active,anon_card_active,public_listing_use_generic_copy,listing_status,crm_stage,distribution_status,anon_display_name,anon_summary,is_archived,owner_email,updated_at,created_at';
  const businessFields='id,internal_name,owner_name,owner_phone,field,city,created_at,agreement_status,public_listing_active,distribution_status,is_archived,is_test';
  const buyerFields='id,full_name,phone,current_business_info,requested_field,last_call_at,meeting_summary,agreement_status,created_at';

  // ---------- מקום במסך: חיפוש וגלילה נשמרים וחוזרים אחרי רענון / חזרה מכרטיס ----------
  function savePlace(){try{sessionStorage.setItem(STATE_KEY,JSON.stringify({q:$('ccSearch').value,y:Math.round(root.scrollY||0)}));}catch(_){}}
  function readPlace(){try{return JSON.parse(sessionStorage.getItem(STATE_KEY)||'null');}catch(_){return null;}}

  // ---------- ציור ----------
  function stateButton(b,def){
    const row=def.key==='agents'?{grants:grantCounts.get(b.id)||0}:channels.get(b.id)?.[def.key];
    const s=buttonState(def.key,b,row);
    const on=s.state!=='off';
    const btn=el('button',undefined,'cc-toggle cc-'+s.state+(def.key==='ad_report'?' cc-report':''));
    btn.type='button';
    btn.dataset.key=def.key;
    btn.setAttribute('aria-pressed',on?'true':'false');
    const mark=s.state==='on'?'✓ ':s.state==='wait'?'⏳ ':s.state==='partial'?'◐ ':'';
    btn.append(el('span',def.label,'cc-toggle-label'),el('span',mark+s.text,'cc-toggle-state'));
    btn.title=def.label+': '+s.text+(s.why?' ('+s.why+')':'')+(on?'. לחיצה תכבה':'. לחיצה תדליק');
    btn.setAttribute('aria-label',btn.title);
    if(busy.has(b.id))btn.disabled=true;
    if(def.key==='agents'){
      // 6.0: לחיצה פותחת בחירת סוכנים בתוך המסך (אותה פונקציה של כרטיס העסק), לא מדליקה/מכבה ישר.
      btn.title=def.label+': '+s.text+'. לחיצה פותחת בחירה של מי מהסוכנים רואה את העסק';
      btn.setAttribute('aria-label',btn.title);
      btn.addEventListener('click',()=>void openAgentsPanel(b.id));
    }else btn.addEventListener('click',()=>void toggle(b.id,def.key));
    return btn;
  }
  function portalChip(b){
    const account=portals?.find(x=>x.business_id===b.id)||null;
    const s=portalState(account,portals!==null);
    const btn=el('button',undefined,'cc-toggle cc-portal cc-'+s.state);btn.type='button';btn.dataset.key='portal';
    btn.disabled=busy.has(b.id);
    btn.append(el('span','פורטל','cc-toggle-label'),el('span',(s.state==='on'?'✓ ':s.state==='wait'?'⏳ ':'')+s.text,'cc-toggle-state'));
    btn.title='פורטל בעל העסק: '+s.text+'. לחיצה פותחת את ניהול הפורטל כאן במסך';
    btn.setAttribute('aria-label',btn.title);
    btn.addEventListener('click',()=>void openPortalPanel(b.id));
    return btn;
  }
  // 5.0: לחיצה על פורטל פותחת חלון ניהול בתוך מרכז הבקרה, בלי לעזוב את המסך.
  // החלון מציג נתוני כניסה ושימוש, ומתחתיו אותו רכיב פורטל של כרטיס העסק (BSDSellerPortal.mount):
  // צפייה כבעל העסק, איפוס סיסמה ושליחה, שליחה במייל, חסימה/הפעלה, מחיקה ופתיחת חשבון.
  // שום דבר לא נשלח בלי לחיצה מפורשת של המשתמש על כפתור שליחה ברכיב.
  let portalPanelId=null,closingByBack=false;
  function statLine(host,label,value){const r=el('div',undefined,'cc-stat');r.append(el('span',label,'cc-stat-label'),el('strong',value,'cc-stat-value'));host.append(r);}
  function drawPortalStats(id){
    const host=$('ccPortalStats');if(!host||portalPanelId!==id)return;
    host.replaceChildren();
    if(portals===null){host.append(el('p','נתוני השימוש לא נטענו. אפשר ללחוץ "רענן" במסך הראשי.'));return;}
    const a=portals.find(x=>x.business_id===id&&x.status!=='deleted');
    if(!a){host.append(el('p','אין לעסק חשבון פורטל. אפשר לפתוח חשבון בסימון "פתח חשבון בפורטל" למטה.','cc-stat-empty'));return;}
    const grid=el('div',undefined,'cc-stats');
    statLine(grid,'מצב',portalState(a).text);
    statLine(grid,'שם משתמש',a.username||missing);
    statLine(grid,'נפתח',when(a.created_at));
    statLine(grid,'כניסות',String(a.login_count||0));
    statLine(grid,'כניסה אחרונה',a.last_login_at?when(a.last_login_at):'טרם נכנס');
    statLine(grid,'צפיות בקבצים',String(a.view_count||0));
    statLine(grid,'הורדות',String(a.download_count||0));
    host.append(grid);
    if(a.logins?.length){const box=el('details',undefined,'cc-stat-more');box.append(el('summary','כניסות אחרונות ('+Math.min(a.logins.length,10)+')'));const ul=el('ul');for(const t of a.logins.slice(0,10))ul.append(el('li',when(t)));box.append(ul);host.append(box);}
    if(a.files?.length){const box=el('details',undefined,'cc-stat-more');box.append(el('summary','קבצים שנפתחו לאחרונה ('+Math.min(a.files.length,10)+')'));const ul=el('ul');for(const f of a.files.slice(0,10))ul.append(el('li',textValue(f.name)+' · '+(f.mode==='download'?'הורדה':'צפייה')+' · '+when(f.at)));box.append(ul);host.append(box);}
  }
  async function openPortalPanel(id){
    const b=businessRows.find(x=>x.id===id);if(!b)return;
    const sp=root.BSDSellerPortal;if(!sp||typeof sp.mount!=='function'){toast('שירות הפורטל לא נטען. אפשר לרענן את המסך.');return;}
    const dlg=$('ccPortalDialog');
    // רק רכיב פורטל אחד יכול להתקיים במסך (הרכיב מחפש לפי id קבוע).
    d.querySelectorAll('#sellerPortalCard').forEach(x=>x.remove());
    agentsPanelId=null;agentsState=null;portalPanelId=id;
    $('ccPortalTitle').textContent='פורטל · '+textValue(b.internal_name);
    const body=$('ccPortalBody');body.replaceChildren();
    const stats=el('section',undefined,'cc-portal-stats');stats.id='ccPortalStats';stats.setAttribute('aria-label','נתוני שימוש בפורטל');
    const holder=el('div',undefined,'cc-portal-card');
    body.append(stats,holder);
    drawPortalStats(id);
    if(!dlg.open){dlg.showModal();try{root.history.pushState({ccPortal:id},'');}catch(_){}}
    let biz={id:b.id,internal_name:b.internal_name,agreement_status:b.agreement_status,is_archived:b.is_archived};
    try{const r=await db().from('businesses').select('id,internal_name,agreement_status,is_archived,owner_email,owner_name,owner_phone').eq('id',id).maybeSingle();if(r.data)biz=r.data;}catch(_){}
    if(portalPanelId!==id)return;
    holder.innerHTML=sp.markup(biz);
    try{await sp.mount(biz);}catch(e){toast(e.message||'טעינת הפורטל נכשלה');}
  }
  async function afterPortalChange(id){await loadPortals();if(portals!==null){drawPortalStats(id);redrawOne(id,null);notify(id);}}
  function closePortalPanel(){
    const agentsId=agentsPanelId;agentsPanelId=null;agentsState=null;
    if(agentsId){if(!closingByBack&&root.history.state&&root.history.state.ccPortal){try{root.history.back();}catch(_){}}closingByBack=false;void reloadOne(agentsId,null).catch(()=>{}).then(()=>{$('ccList').querySelector('[data-id="'+agentsId+'"] [data-key="agents"]')?.focus({preventScroll:true});});return;}
    const id=portalPanelId;portalPanelId=null;
    d.querySelectorAll('#sellerPortalCard').forEach(x=>x.remove());
    if(!closingByBack&&root.history.state&&root.history.state.ccPortal){try{root.history.back();}catch(_){}}
    closingByBack=false;
    if(id)void afterPortalChange(id).then(()=>{const btn=$('ccList').querySelector('[data-id="'+id+'"] [data-key="portal"]');btn?.focus({preventScroll:true});});
  }

  // ---------- 6.0: סוכנים מורשים בתוך המסך ----------
  // אותו מודל של כרטיס העסק: distribution_status (כל המורשים / נבחרים / לא מופץ)
  // + הרשאות אישיות ב-business_access_grants (ללא גישה / אנונימי בלבד / גישה מלאה). שום הודעה לא נשלחת לסוכנים.
  const ACCESS_LEVELS={'':'לפי ההגדרה הכללית',anonymous:'אנונימי בלבד',full:'גישה מלאה (גלוי)',none:'ללא גישה'};
  const ROLE_TEXT={agent_authorized:'סוכן מורשה',agent:'סוכן',viewer:'צופה',user:'משתמש'};
  let agentsPanelId=null,agentsState=null;
  async function loadGrantCounts(){
    try{const rows=await readAll(()=>db().from('business_access_grants').select('id,business_id').eq('active',true).order('id'));const m=new Map();for(const r of rows)m.set(r.business_id,(m.get(r.business_id)||0)+1);grantCounts=m;}
    catch(_){}
  }
  async function loadGrantsOf(id){
    const r=await db().from('business_access_grants').select('id,granted_to,access_level').eq('business_id',id).eq('active',true);
    if(r.error)throw Error('לא ניתן לקרוא את הרשאות הסוכנים של העסק');
    return r.data||[];
  }
  function agentsModeText(mode){return mode==='all_authorized'?'כל הסוכנים המורשים רואים את העסק באופן אנונימי':mode==='selective'?'רק הסוכנים שבחרת למטה':'העסק לא מופץ לסוכנים (רק מי שקיבל הרשאה אישית)';}
  async function openAgentsPanel(id){
    const b=businessRows.find(x=>x.id===id);if(!b)return;
    const dlg=$('ccPortalDialog');
    d.querySelectorAll('#sellerPortalCard').forEach(x=>x.remove());
    portalPanelId=null;agentsPanelId=id;
    $('ccPortalTitle').textContent='סוכנים מורשים · '+textValue(b.internal_name);
    const body=$('ccPortalBody');body.replaceChildren(el('p','טוען סוכנים והרשאות…'));
    if(!dlg.open){dlg.showModal();try{root.history.pushState({ccPortal:id},'');}catch(_){}}
    try{
      const [fresh,grants,users]=await Promise.all([freshBusiness(id),loadGrantsOf(id),db().rpc('get_active_users_basic').then(r=>{if(r.error)throw Error('לא ניתן לקרוא את רשימת הסוכנים');return r.data||[];})]);
      if(agentsPanelId!==id)return;
      const original=new Map(grants.map(g=>[g.granted_to,g]));
      // מנהלים רואים הכול ממילא, לכן לא מוצגים. משתמשים עם הרשאה קיימת מוצגים תמיד.
      const people=users.filter(u=>!['admin','manager'].includes(u.role)||original.has(u.id))
        .sort((x,y)=>(x.role==='agent_authorized'?0:1)-(y.role==='agent_authorized'?0:1)||String(x.full_name||x.email).localeCompare(String(y.full_name||y.email),'he'));
      agentsState={id,fresh,original,people,mode:fresh.distribution_status||'not_distributed'};
      drawAgentsPanel();
    }catch(e){if(agentsPanelId===id)body.replaceChildren(el('p',e.message||'הטעינה נכשלה','cc-row-error'));}
  }
  function drawAgentsPanel(){
    const st=agentsState,body=$('ccPortalBody');if(!st||agentsPanelId!==st.id)return;
    body.replaceChildren();
    body.append(el('p','סוכן מורשה רואה עסק שהופץ "לכל הסוכנים המורשים" באופן אנונימי. סוכן רגיל רואה רק עסק שקיבל עליו הרשאה אישית. הרשאה אישית גוברת על ההגדרה הכללית. שום הודעה לא נשלחת לסוכנים.','cc-agents-help'));
    const modes=el('fieldset',undefined,'cc-agents-modes');modes.append(el('legend','הגדרה כללית לעסק'));
    for(const [value,label] of [['all_authorized','כל הסוכנים המורשים'],['selective','רק סוכנים נבחרים'],['not_distributed','לא מופץ לסוכנים']]){
      const lab=el('label',undefined,'cc-agents-mode'+(st.mode===value?' cc-on':''));const r=el('input');r.type='radio';r.name='ccAgentsMode';r.value=value;r.checked=st.mode===value;
      r.addEventListener('change',()=>{st.mode=value;drawAgentsPanel();});
      lab.append(r,el('span',label));modes.append(lab);
    }
    modes.append(el('p',agentsModeText(st.mode),'cc-agents-mode-text'));
    body.append(modes);
    const list=el('div',undefined,'cc-agents-list');list.append(el('h3','הרשאה אישית לכל סוכן'));
    if(!st.people.length)list.append(el('p','אין סוכנים פעילים במערכת.'));
    for(const u of st.people){
      const row=el('div',undefined,'cc-agent');
      const who=el('div',undefined,'cc-agent-who');who.append(el('strong',textValue(u.full_name||u.email)),el('span',ROLE_TEXT[u.role]||u.role||'','cc-agent-role'));
      const sel=el('select');sel.setAttribute('aria-label','רמת גישה של '+textValue(u.full_name||u.email));sel.dataset.user=u.id;
      for(const [v,t] of Object.entries(ACCESS_LEVELS)){const o=el('option',t);o.value=v;sel.append(o);}
      sel.value=st.original.get(u.id)?.access_level||'';
      const eff=el('span',undefined,'cc-agent-effect');
      const effect=()=>{const lvl=sel.value;eff.textContent='בפועל: '+(lvl==='full'?'רואה הכול, כולל שם ופרטים':lvl==='anonymous'?'רואה כרטיס אנונימי':lvl==='none'?'לא רואה את העסק':(st.mode==='all_authorized'&&u.role==='agent_authorized')?'רואה כרטיס אנונימי':'לא רואה את העסק');row.classList.toggle('cc-agent-changed',(st.original.get(u.id)?.access_level||'')!==lvl);};
      sel.addEventListener('change',effect);effect();
      row.append(who,sel,eff);list.append(row);
    }
    body.append(list);
    const bar=el('div',undefined,'cc-agents-bar');
    const save=button('שמור הרשאות סוכנים',()=>void saveAgents());save.className='cc-primary';save.id='ccAgentsSave';
    const status=el('span','',undefined);status.id='ccAgentsStatus';status.setAttribute('role','status');
    bar.append(save,status);body.append(bar);
  }
  async function saveAgents(){
    const st=agentsState;if(!st)return;const id=st.id;
    const btn=$('ccAgentsSave'),status=$('ccAgentsStatus');btn.disabled=true;status.textContent='שומר…';
    busy.add(id);redrawOne(id,null);
    try{
      const draft=new Map([...$('ccPortalBody').querySelectorAll('select[data-user]')].map(s=>[s.dataset.user,s.value]));
      const changes=[...draft].filter(([u,lvl])=>(st.original.get(u)?.access_level||'')!==lvl);
      // בדיקה מול השמור עכשיו, כמו בכרטיס: אם מישהו שינה בינתיים, עוצרים.
      const saved=new Map((await loadGrantsOf(id)).map(g=>[g.granted_to,g]));
      for(const [u] of changes){const was=st.original.get(u),now=saved.get(u);if(was?.id!==now?.id||was?.access_level!==now?.access_level)throw Error('הרשאה של אחד הסוכנים השתנתה בכרטיס העסק בזמן הזה. סוגרים ופותחים שוב.');}
      for(const [u,lvl] of changes){
        const prev=st.original.get(u);
        const fields=lvl?{access_level:lvl,granted_by:actorId}:{revoked_at:new Date().toISOString(),revoked_by:actorId};
        const r=prev?await db().from('business_access_grants').update(fields).eq('id',prev.id).eq('business_id',id).eq('active',true).eq('access_level',prev.access_level).select('id').single()
                    :await db().from('business_access_grants').insert({...fields,business_id:id,granted_to:u}).select('id').single();
        if(r.error)throw Error('שמירת הרשאה נכשלה: '+r.error.message);
        if(lvl)st.original.set(u,{id:r.data.id,access_level:lvl});else st.original.delete(u);
        try{await db().from('audit_log').insert({table_name:'businesses',record_id:id,action:lvl?'set_access_level':'revoke_access',actor_id:actorId,details:{user:u,level:lvl||null,source:'control_center'}});}catch(_){}
      }
      const fresh=await freshBusiness(id);
      if(fresh.distribution_status!==st.mode){
        await setAgents(id,st.mode);
        try{await db().from('audit_log').insert({table_name:'businesses',record_id:id,action:'set_distribution_mode',actor_id:actorId,details:{mode:st.mode,source:'control_center'}});}catch(_){}
      }
      grantCounts.set(id,st.original.size);
      status.textContent=changes.length||fresh.distribution_status!==st.mode?'נשמר. הכרטיס של העסק מעודכן.':'לא היה מה לשמור.';
      notify(id);
    }catch(e){status.textContent=e.message||'השמירה נכשלה';}
    finally{busy.delete(id);btn.disabled=false;try{await reloadOne(id,null);}catch(_){redrawOne(id,null);}drawAgentsAfterSave(id);}
  }
  function drawAgentsAfterSave(id){if(agentsPanelId!==id||!agentsState)return;const msg=$('ccAgentsStatus')?.textContent||'';drawAgentsPanel();if($('ccAgentsStatus'))$('ccAgentsStatus').textContent=msg;}
  async function loadPortals(){
    const sp=root.BSDSellerPortal;
    try{
      if(!sp||typeof sp.api!=='function')throw Error('no portal api');
      const r=await sp.api('admin_overview');
      portals=(r.accounts||[]).filter(a=>a&&a.business_id).map(a=>({business_id:a.business_id,status:a.status,pending:!!a.pending,username:a.username,created_at:a.created_at,login_count:a.login_count||0,last_login_at:a.last_login_at||null,logins:a.logins||[],view_count:a.view_count||0,download_count:a.download_count||0,files:a.files||[]}));
    }catch(_){portals=null;}
  }
  function notes(b){
    const out=[];const rows=channels.get(b.id)||{};
    const web=buttonState('website',b,null);
    if(web.state==='wait')out.push('אתר: מסומן לפרסום אבל לא מוצג באתר, כי '+web.why+'.');
    if(rows.whatsapp?.enabled===true)out.push('וואטסאפ: הסימון נשמר, שליחת וואטסאפ עסקי עוד לא מחוברת במערכת.');
    if(rows.ad_report?.enabled===true&&!String(b.owner_email||'').trim())out.push('דוח פרסום: אין מייל של בעל העסק בכרטיס, לכן הדוח יישמר בדרייב ולא יישלח במייל.');
    return out;
  }
  async function loadAgreementSnapshot(){
    const [rows,prefs]=await Promise.all([
      readAll(()=>db().from('rpt_agreements').select('id,entity,kind,name,contact,agreement_status,sent_at,signed_at,archived').eq('archived',false).order('entity').order('id')),
      readAll(()=>db().from('bsd_control_visibility').select('record_table,record_id,hidden').eq('owner_id',actorId).order('record_table').order('record_id'))
    ]);
    agreementRows=rows;if(!visibilityBusy)visibility=new Map(prefs.map(p=>[visibleKey(p.record_table,p.record_id),p.hidden]));agreementLoaded=true;drawAgreements();
  }
  async function changeVisibility(table,id){
    if(visibilityBusy||!agreementLoaded)return;
    visibilityBusy=true;
    try{
      const hidden=!isHidden(table,id);
      const {data,error}=await db().from('bsd_control_visibility').upsert({owner_id:actorId,record_table:table,record_id:id,hidden,updated_at:new Date().toISOString()},{onConflict:'owner_id,record_table,record_id'}).select('record_table,record_id,hidden').single();
      if(error||data?.hidden!==hidden||data?.record_id!==id)throw Error('לא ניתן לאמת שמירת התצוגה');
      visibility.set(visibleKey(table,id),hidden);draw();drawAgreements();
      toast(hidden?'הוסתר ממרכז הבקרה בלבד':'הוחזר לתצוגה');
    }catch(e){toast(e.message||'שמירת התצוגה נכשלה');}
    finally{visibilityBusy=false;}
  }
  function visibilityButton(table,id){
    const btn=button(isHidden(table,id)?'החזר לתצוגה':'הסתר מהבקרה',()=>void changeVisibility(table,id));
    btn.className='cc-hide';btn.disabled=!agreementLoaded;return btn;
  }
  function drawAgreements(){
    const box=$('ccAgList'),counts=$('ccAgCounts');
    if(!agreementLoaded){box.replaceChildren(el('p','טוען נתוני הסכמים…'));return;}
    const hidden=hiddenOnly(), q=$('ccAgSearch').value.trim().toLowerCase(), filter=$('ccAgFilter').value;
    // A seller lead transferred using the same ID is represented by its actual business card.
    const bizIds=new Set(agreementRows.filter(r=>r.entity==='businesses').map(r=>r.id));
    const unique=agreementRows.filter(r=>!(r.entity==='leads'&&r.kind==='מוכר'&&bizIds.has(r.id)));
    const relevant=unique.filter(r=>isHidden(r.entity,r.id)===hidden);
    const visible=relevant.filter(r=>(!q||[r.name,r.contact,r.kind].some(x=>String(x||'').toLowerCase().includes(q)))&&(filter==='all'||agreementState(r.agreement_status).cls===filter));
    counts.replaceChildren(...[['ממתינים לחתימה','wait'],['חתומים','on'],['ללא הסכם','off']].map(([label,cls])=>el('strong',label+': '+relevant.filter(r=>agreementState(r.agreement_status).cls===cls).length,'cc-badge cc-'+cls)),el('span','מוסתרים: '+unique.filter(r=>isHidden(r.entity,r.id)).length));
    box.replaceChildren();
    for(const r of visible){
      const row=el('div',undefined,'cc-ag-row'),ag=agreementState(r.agreement_status);
      const name=cardLink(r.name||r.contact,r.entity==='leads'?'leads-hub.html':r.entity+'.html',r.id);name.classList.add('cc-name');
      const stamp=ag.cls==='on'?r.signed_at:ag.cls==='wait'?r.sent_at:null;
      row.append(name,el('span',r.kind),el('span',ag.text,'cc-badge cc-'+ag.cls));
      if(ag.cls!=='off')row.append(el('small',stamp?when(stamp):'תאריך לא תועד'));
      row.append(visibilityButton(r.entity,r.id));box.append(row);
    }
    if(!visible.length)box.append(el('p','אין רשומות בתצוגה זו'));
  }
  function rowItem(b){
    const li=el('li',undefined,'cc-row');li.dataset.id=b.id;
    const head=el('div',undefined,'cc-row-head');
    const name=cardLink(b.internal_name,'businesses.html',b.id);name.classList.add('cc-name');name.addEventListener('click',savePlace);
    const ag=agreementState(b.agreement_status);
    const count=activeCount(b,channels.get(b.id));
    head.append(name,el('span',ag.text,'cc-badge cc-'+ag.cls),el('span',count+' מתוך '+BUTTONS.length+' פעילים','cc-count'));
    const hist=button('היסטוריה',()=>void showBusinessHistory(b));hist.className='cc-history';
    head.append(hist,visibilityButton('businesses',b.id));
    const grid=el('div',undefined,'cc-buttons');grid.setAttribute('role','group');grid.setAttribute('aria-label','ערוצי הפצה של '+textValue(b.internal_name));
    for(const def of BUTTONS)if(def.key!=='ad_report')grid.append(stateButton(b,def));
    grid.append(portalChip(b));
    grid.append(stateButton(b,BUTTONS.find(x=>x.key==='ad_report')));
    li.append(head,grid);
    const n=notes(b);
    if(n.length){const box=el('div',undefined,'cc-notes');for(const t of n)box.append(el('p',t));li.append(box);}
    const err=channels.get(b.id)?.__error;
    if(err)li.append(el('p',err,'cc-row-error'));
    return li;
  }
  function filtered(){const q=$('ccSearch').value.trim().toLowerCase();return businessRows.filter(b=>isHidden('businesses',b.id)===hiddenOnly()&&String(b.internal_name||'').toLowerCase().includes(q));}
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
      await loadAgreementSnapshot();
      const a=await Promise.all([
        readAll(()=>db().from('businesses').select(listFields).eq('is_archived',false).eq('is_test',false).order('created_at', { ascending:false, nullsFirst:false }).order('id', { ascending:false })),
        loadPortals().then(()=>portals),
        loadGrantCounts(),
        optional(()=>db().from('marketing_report_runs').select('id,business_id,period_to,pdf_status,portal_status,last_verified_at').order('id'))
      ]);
      [businessRows,portals,,reports]=a;
      businessRows.sort((a,b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0) || String(b.id).localeCompare(String(a.id)));
      const next=new Map();
      for(let i=0;i<businessRows.length;i+=8){
        await Promise.all(businessRows.slice(i,i+8).map(async b=>{
          try{const {data,error}=await db().rpc('business_distribution_list',{p_business_id:b.id});if(!error&&Array.isArray(data))next.set(b.id,Object.fromEntries(data.map(x=>[x.channel,x])));else next.set(b.id,{__error:'לא ניתן לקרוא את ערוצי ההפצה של העסק הזה.'});}
          catch(_){next.set(b.id,{__error:'לא ניתן לקרוא את ערוצי ההפצה של העסק הזה.'});}
        }));
      }
      channels=next;
if($('ccBusiness')){const selected=$('ccBusiness').value;$('ccBusiness').replaceChildren(el('option','כל העסקים'));$('ccBusiness').firstChild.value='';
      for(const b of businessRows){const o=el('option',textValue(b.internal_name));o.value=b.id;$('ccBusiness').append(o);}
      if(businessRows.some(b=>b.id===selected))$('ccBusiness').value=selected;}
      const y=root.scrollY;
      draw();
      if(!restored){restored=true;const place=readPlace();if(place&&Number.isFinite(place.y))root.scrollTo(0,place.y);}
      else root.scrollTo(0,y);
      $('ccLoadStatus').textContent=filtered().length+' עסקים מוצגים · עודכן '+when(new Date().toISOString());
    }catch(e){if(!quiet&&!businessRows.length){channels.clear();$('ccList').replaceChildren();} if(!agreementLoaded)$('ccAgList').replaceChildren(el('p','נתוני ההסכמים לא אומתו. יש לרענן.'));$('ccLoadStatus').textContent=e.message||'הטעינה נכשלה';}
    finally{loading=false;$('ccReload').disabled=false;}
  }

  // 12.12.2026 (ברוך): בלי חלון אישור ובלי הודעת "בטל". לחיצה מבצעת מיד, וההיסטוריה שומרת כל שינוי.
  // הודעה קצרה מופיעה רק אם השמירה נכשלה, ונעלמת לבד או בנגיעה.
  function toast(text){
    clearTimeout(undoTimer);
    $('ccToastText').textContent=text;$('ccToast').hidden=false;
    undoTimer=setTimeout(()=>{$('ccToast').hidden=true;},5000);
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
    const on=isOn(key,b,channels.get(id)?.[key]);
    try{
      if(key==='website'){await run(id,key,()=>setWebsite(id,!on));return;}
      if(key==='agents'){await run(id,key,()=>setAgents(id,on?'not_distributed':'all_authorized'));return;}
      if(CHANNEL_KEYS.includes(key))await run(id,key,()=>setChannel(id,key,!on));
    }catch(_){/* הודעת השגיאה כבר הוצגה */}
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

  async function loadSmartSaved(openSmart){const box=$('ccSaved');try{const {data,error}=await db().from('smart_report_saved').select('id,title,request').order('created_at', { ascending:false, nullsFirst:false }).order('id', { ascending:false }).limit(20);if(error)throw error;box.replaceChildren();if(!data||!data.length){box.append(el('p','עדיין אין דוחות שמורים. אחרי שמפיקים דוח לוחצים "שמור דוח", והוא יופיע כאן להפקה בלחיצה אחת.'));return;}for(const r of data){const b=el('button',textValue(r.title||r.request),'cc-saved-item');b.type='button';b.title=textValue(r.request);b.addEventListener('click',()=>openSmart(r.request));box.append(b);}}catch(_){box.replaceChildren(el('p','לא הצלחתי לטעון את הדוחות השמורים. אפשר ללחוץ "רענן".'));}}
  async function init(){
    try{
      await staff();$('ccAuth').hidden=true;$('ccContent').hidden=false;
      const place=readPlace();if(place?.q)$('ccSearch').value=place.q;
            $('ccSearch').addEventListener('input',()=>{draw();savePlace();});
      $('ccShowHidden').addEventListener('change',()=>{draw();drawAgreements();});
      $('ccAgSearch').addEventListener('input',drawAgreements);$('ccAgFilter').addEventListener('change',drawAgreements);
      $('ccReload').addEventListener('click',()=>{void refresh();void loadSmartSaved(openSmart);});
      $('ccClose').addEventListener('click',()=>$('ccDialog').close());
      $('ccPortalClose').addEventListener('click',()=>$('ccPortalDialog').close());
      $('ccPortalDialog').addEventListener('close',closePortalPanel);
      // כפתור "חזרה" של הדפדפן/הטלפון כשחלון הפורטל פתוח: סוגר את החלון ונשאר באותו מקום ברשימה.
      root.addEventListener('popstate',()=>{if($('ccPortalDialog').open){closingByBack=true;$('ccPortalDialog').close();}});
      if(root.history.state&&root.history.state.ccPortal){try{root.history.replaceState(null,'');}catch(_){}}
      // שינוי בחשבון מתוך רכיב הפורטל: מעדכנים את הנתונים בחלון ואת הכפתור בשורה.
      root.addEventListener('bsd:seller-portal-changed',e=>{const id=e.detail?.businessId;if(!id||id!==portalPanelId)return;const a=portals?.find(x=>x.business_id===id&&x.status!=='deleted');const active=!!a&&a.status==='active'&&!a.pending;if(active!==!!e.detail.active)void afterPortalChange(id);});
      // חזרה למסך בכפתור "חזרה" (גם כשהדפדפן משחזר את הדף מהזיכרון): מרעננים בשקט ונשארים באותו מקום.
      root.addEventListener('pageshow',e=>{if(e.persisted&&!busy.size)void refresh(true);});
      $('ccPrint').addEventListener('click',()=>{if(currentPrintable)root.print();});
      $('ccToast').addEventListener('click',()=>{clearTimeout(undoTimer);$('ccToast').hidden=true;});
      // דוחות חכמים: הבקשה נפתחת במחולל הדוחות החכם, ו"חזרה" מחזירה בדיוק לכאן.
      const openSmart=q=>{q=String(q||'').trim();if(!q){$('ccSmartRequest').focus();return;}savePlace();root.location.href='smart-reports.html?from=cc&q='+encodeURIComponent(q);};
      $('ccSmartForm').addEventListener('submit',e=>{e.preventDefault();openSmart($('ccSmartRequest').value);});
      $('ccSmartRequest').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();openSmart($('ccSmartRequest').value);}});
      d.querySelectorAll('[data-smart]').forEach(b=>b.addEventListener('click',()=>openSmart(b.dataset.smart)));
      void loadSmartSaved(openSmart);
      let scrollT=null;root.addEventListener('scroll',()=>{clearTimeout(scrollT);scrollT=setTimeout(savePlace,200);},{passive:true});
      root.addEventListener('pagehide',savePlace);
      // סנכרון עם כרטיס העסק ומסך ההפצה (אותו דפדפן מיד; מכשיר אחר בחזרה ללשונית).
      if(broadcast)broadcast.addEventListener('message',e=>{if(idPattern.test(e.data||'')&&!busy.has(e.data))reloadOne(e.data).catch(()=>{});});
      root.addEventListener('storage',e=>{if(e.key!=='bsd-distribution-change'||!e.newValue)return;try{const m=JSON.parse(e.newValue);if(idPattern.test(m.id||'')&&!busy.has(m.id))reloadOne(m.id).catch(()=>{});}catch(_){}});
      let lastQuiet=Date.now();
      d.addEventListener('visibilitychange',()=>{if(!d.hidden&&Date.now()-lastQuiet>15000&&!busy.size){lastQuiet=Date.now();void refresh(true);}});
      await refresh();
      let lastFull=Date.now();
      root.BSDReportingLive.start(db(),'control',async scopes=>{
        if([...scopes].some(x=>['businesses','business_distribution_channels','business_access_grants','seller_portal_accounts','marketing_report_runs'].includes(x))||Date.now()-lastFull>120000){await refresh(true);lastFull=Date.now();return;}
        try{await staff();await loadAgreementSnapshot();draw();$('ccLoadStatus').textContent=filtered().length+' עסקים מוצגים · הסכמים עודכנו '+when(new Date().toISOString());}catch(e){$('ccLoadStatus').textContent='עדכון הסכמים נכשל: '+e.message;}
      },{ready:()=>!busy.size&&!visibilityBusy&&!loading,scopes:['businesses','leads','brokers','activity_log','business_distribution_channels','business_access_grants','seller_portal_accounts','marketing_report_runs','bsd_control_visibility']});
    }catch(e){$('ccAuth').textContent=e.message||'לא ניתן לאמת הרשאות';$('ccAuth').append(d.createTextNode(' '),link('חזרה להתחברות','login.html'));}
  }
  d.addEventListener('DOMContentLoaded',init,{once:true});
})(typeof window==='object'?window:null);

