'use strict';
const app=document.getElementById('app'), account=document.getElementById('account');
let me=null,tab='assets',viewing=null,lastHeartbeat=0,releaseInfo=null;
const dayFmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
function workingDate(){const p=Object.fromEntries(dayFmt.formatToParts(new Date()).map(x=>[x.type,x.value]));const d=new Date(Date.UTC(+p.year,+p.month-1,+p.day));if(+p.hour<6)d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10)}
function paintVersion(){if(!releaseInfo)return;const day=workingDate(),delta=Math.round((Date.parse(day)-Date.parse(releaseInfo.day))/86400000),major=Number(releaseInfo.version.split('.')[0]);const vers=delta>0?(major+delta)+'.0':releaseInfo.version;document.getElementById('version-number').textContent='גרסה '+vers;const when=delta>0?day:releaseInfo.day;document.getElementById('version-date').dateTime=when;document.getElementById('version-date').textContent=when.split('-').reverse().join('.')}
function versionHeaders(response){const version=response.headers.get('X-Matrix-Version'),day=response.headers.get('X-Matrix-Version-Day');if(version&&day){releaseInfo={version,day};paintVersion()}}
async function freshVersion(){try{const r=await fetch('/api/version',{cache:'no-store'});if(r.ok){releaseInfo=await r.json();paintVersion()}}catch{}}
setInterval(paintVersion,60000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')freshVersion()});window.addEventListener('focus',freshVersion);freshVersion();
const el=(name,text,cls)=>{const n=document.createElement(name);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,fn,cls='')=>{const n=el('button',text,cls);n.type='button';n.onclick=()=>Promise.resolve(fn()).catch(showError);return n};
const fields=(names,values={})=>{const f=el('div',undefined,'grid');for(const [id,label,type] of names){let l=el('label',label),x=el(type==='textarea'?'textarea':'input');x.name=id;if(type&&type!=='textarea')x.type=type;x.value=values[id]??'';l.append(x);f.append(l)}return f};
const val=f=>Object.fromEntries(new FormData(f).entries());
function table(headers,rows){const t=el('table'),thead=el('thead'),tr=el('tr');headers.forEach(h=>tr.append(el('th',h)));thead.append(tr);t.append(thead);const tb=el('tbody');for(const row of rows){const tr=el('tr');row.forEach(x=>{const td=el('td'); if(x instanceof Node)td.append(x);else td.textContent=x??'';tr.append(td)});tb.append(tr)}t.append(tb);const wrapper=el('div',undefined,'scroll');wrapper.append(t);return wrapper}
async function api(url,method='GET',data){const r=await fetch('/api'+url,{method,headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),credentials:'same-origin'});versionHeaders(r);const j=await r.json();if(!r.ok)throw Error(j.error||'אירעה שגיאה');return j}
function showError(e){let m=document.getElementById('message');if(!m){m=el('p',undefined,'error');m.id='message';app.prepend(m)}m.textContent=e.message;m.className='error'}
function section(title){const s=el('section',undefined,'card');s.append(el('h2',title));return s}
function stopView(){viewing=null;lastHeartbeat=0}
function setTab(t){stopView();tab=t;return dashboard()}
function notice(text){return el('div',text,'notice')}
async function dashboard(){
 app.replaceChildren();account.replaceChildren(el('div',me.displayName),btn('יציאה',async()=>{await api('/logout','POST',{});location.href='/'},'secondary'));
 app.append(notice('סביבת בדיקה נפרדת. שינויים כאן אינם מעדכנים את קונקט 360. גישה חיצונית עדיין נעולה; הדוחות, Drive והחיבור האוטומטי בהליך מעבר.'));
 const nav=el('nav');nav.append(btn('חזרה למטריקס',()=>location.assign('/original/real-estate.html'),'secondary'));for(const [key,label] of [['assets','נכסים'],['brokers','מתווכים'],['users','משתמשים והרשאות'],['audit','היסטוריית משתמשים'],['migration','אימות העברה']])if(me.role==='admin'||key==='assets')nav.append(btn(label,()=>setTab(key),tab===key?'':'secondary'));app.append(nav);
 if(tab==='assets'){const rows=await api('/assets'),s=section('נכסים');if(me.role==='admin')s.append(btn('הוספת נכס',()=>editAsset({})));s.append(table(['קוד','נכס','עיר','סוג','מחיר','פעולה'],rows.map(a=>[a.reference_code,a.title,a.city,a.category,a.price,btn('פתיחת נכס',()=>openAsset(a.id),'secondary')])));app.append(s)}
 if(tab==='brokers'){const rows=await api('/brokers'),s=section('מתווכים ומביאי עסקאות');s.append(btn('מתווך חדש',()=>brokerForm(s)));s.append(table(['שם','טלפון','אימייל','מקור','קישור מקור'],rows.map(a=>[a.first_name+' '+a.last_name,a.phone,a.email,a.notes,a.source_id?'Connect360':'MATRIX'])));app.append(s)}
 if(tab==='users'){const users=await api('/users'),assets=await api('/assets'),s=section('משתמשים והרשאות');s.append(btn('משתמש חדש',()=>userForm(s)));s.append(table(['שם','שם משתמש','הרשאה','מצב','פעולה'],users.map(u=>[u.display_name,u.email,u.role,u.enabled?(u.activated?'פעיל':'ממתין להפעלה'):'מושבת',u.role==='admin'?'מנהל':btn('ניהול הרשאות',()=>grantForm(s,u,assets),'secondary')])));app.append(s)}
 if(tab==='audit'){const users=await api('/users'),s=section('היסטוריית משתמשים'),f=el('form'),sel=el('select');sel.name='user';sel.append(new Option('כל המשתמשים',''));users.forEach(u=>sel.append(new Option(u.display_name,u.id)));f.append(sel,fields([['from','מתאריך','date'],['to','עד תאריך (לא כולל)','date']]));const submit=el('button','סינון');f.append(submit);const results=el('div');f.onsubmit=async e=>{e.preventDefault();try{const params=new URLSearchParams();const v=val(f);if(v.user)params.set('user',v.user);if(v.from)params.set('from',v.from+'T00:00:00+02:00');if(v.to)params.set('to',v.to+'T00:00:00+02:00');let rows=await api('/audit?'+params);results.replaceChildren(table(['זמן','משתמש','פעולה','נכס','פרטים'],rows.map(x=>[new Date(x.at).toLocaleString('he-IL',{timeZone:'Asia/Jerusalem'}),x.display_name||'לא מזוהה',x.action,x.asset_id,JSON.stringify(x.detail)])))}catch(e){showError(e)}};s.append(f,results);app.append(s);f.requestSubmit()}
 if(tab==='migration'){const rows=await api('/migration'),s=section('אימות הגיבוי המופרד');s.append(el('p','הקבצים בגיבוי אומתו לפי גודל, מספר רשומות וחתימת SHA256. נתוני המקור אינם נגישים לשרת האינטרנט.'));s.append(table(['מקור','רשומות','אימות'],rows.map(r=>[r.name,r.rows,r.verified?'תקין':'נכשל'])));app.append(s)}
}
const assetFields=[['title','שם נכס'],['city','עיר'],['street','רחוב'],['house','מספר בית'],['category','סוג נכס'],['price','מחיר'],['block','גוש'],['parcel','חלקה'],['origin','תיאור מקור העסקה']];
async function openAsset(id){const a=await api('/assets/'+id);viewing=id;lastHeartbeat=Date.now();const s=section(a.title);s.append(btn('חזרה לרשימה',()=>setTab('assets'),'secondary'));const d=el('div',undefined,'grid');for(const [k,label] of assetFields){if(a[k]!==undefined){const c=el('div',undefined,'card');c.append(el('div',label,'muted'),el('div',a[k]||'לא הוזן'));d.append(c)}}s.append(d);if(me.role==='admin')s.append(btn('עריכת נכס',()=>editAsset(a)));app.append(s);s.scrollIntoView({behavior:'smooth'})}
async function editAsset(a){stopView();const brokers=await api('/brokers'),s=section(a.id?'עריכת נכס':'נכס חדש'),f=el('form');f.append(fields(assetFields,a));let l=el('label','מקור עסקה: מתווך (חובה)'),select=el('select');select.name='broker_id';select.required=true;select.append(new Option('בחר מתווך',''));brokers.forEach(b=>select.append(new Option(b.first_name+' '+b.last_name,b.id)));select.value=a.broker_id||'';l.append(select);f.append(l,btn('הוספת מתווך חדש',()=>brokerForm(s,async()=>editAsset(a)),'secondary'),el('button','שמירה בסביבת הבדיקה'));f.onsubmit=async e=>{e.preventDefault();try{await api('/assets'+(a.id?'/'+a.id:''),a.id?'PATCH':'POST',val(f));await setTab('assets')}catch(e){showError(e)}};s.append(f);app.append(s);s.scrollIntoView({behavior:'smooth'})}
function brokerForm(s,onSaved){const f=el('form');f.append(fields([['first_name','שם פרטי'],['last_name','שם משפחה'],['phone','טלפון','tel'],['email','אימייל','email'],['notes','איך הגיע אלינו, ממי, מה מחפש ולמה','textarea']]));[...f.querySelectorAll('input,textarea')].forEach(x=>x.required=true);f.append(el('button','שמירת מתווך'));f.onsubmit=async e=>{e.preventDefault();try{await api('/brokers','POST',val(f));f.remove();await(onSaved?onSaved():setTab('brokers'))}catch(e){showError(e)}};s.append(f);f.scrollIntoView({behavior:'smooth'})}
function userForm(s){const f=el('form');f.append(fields([['display_name','שם מלא'],['email','אימייל','email'],['phone','טלפון','tel']]));f.append(el('button','יצירת משתמש ממתין'));f.onsubmit=async e=>{e.preventDefault();try{const r=await api('/users','POST',val(f));f.replaceChildren(notice('המשתמש נוצר במצב ממתין. הזמנות למשתמשים חיצוניים חסומות בסביבת הבדיקה.'));if(r.externalEnabled){const a=el('a','קישור הפעלה חד פעמי');a.href=location.origin+'/'+r.activationFragment;f.append(a)}}catch(e){showError(e)}};s.append(f)}
async function grantForm(s,u,assets){let existing=await api('/users/'+u.id+'/grants'),box=section('הרשאות עבור '+u.display_name);for(const a of assets){const p=el('div',undefined,'card');p.append(el('h3',a.title));const row=el('div',undefined,'row');for(const [key,label] of [['view','צפייה'],['edit','עריכה'],['report','דוחות'],['upload','העלאה'],['download','הורדה']]){const l=el('label',label),ch=el('input');ch.type='checkbox';ch.checked=existing.some(g=>g.asset_id===a.id&&g.action===key);ch.onchange=async()=>{try{await api('/users/'+u.id+'/grants','POST',{asset_id:a.id,action:key,allow:ch.checked})}catch(e){ch.checked=!ch.checked;showError(e)}};l.append(ch);row.append(l)}p.append(row);box.append(p)}box.append(btn('השבתת משתמש',async()=>{if(confirm('להשבית את המשתמש?')){await api('/users/'+u.id+'/disable','POST',{});await setTab('users')}},'danger'));s.append(box)}
setInterval(()=>{if(viewing&&document.visibilityState==='visible'&&Date.now()-lastHeartbeat>=29000){lastHeartbeat=Date.now();api('/assets/'+viewing+'/heartbeat','POST',{visible:true}).catch(()=>stopView())}},30000);
document.querySelectorAll('header img').forEach(i=>i.addEventListener('error',()=>i.hidden=true));
function wirePasswordEye(form){
 for(const button of form.querySelectorAll('.password-eye')){
  const input=button.parentElement.querySelector('input');
  button.onclick=()=>{const show=input.type==='password';input.type=show?'text':'password';button.setAttribute('aria-pressed',String(show));button.setAttribute('aria-label',show?'הסתר סיסמה':'הצג סיסמה');button.title=show?'הסתר סיסמה':'הצג סיסמה';button.classList.toggle('active',show)};
 }
}
async function enter(){const query=new URLSearchParams(location.search);if(query.get('manage')==='1'){const preferred=query.get('tab');if(['assets','brokers','users','audit','migration'].includes(preferred))tab=preferred;return dashboard()}location.replace('/original/real-estate.html')}
async function init(){
 const activation=location.hash.match(/^#activate=([A-Za-z0-9_-]{43})$/);
 if(activation){
  history.replaceState(null,'','/');
  const s=section('הגדרת פרטי התחברות'),f=el('form');s.classList.add('login');
  s.append(el('p','קבע את כתובת האימייל והסיסמה שלך פעם אחת. לאחר מכן תועבר ישירות למערכת.'));
  let emailLabel=el('label','כתובת אימייל'),email=el('input');email.name='email';email.type='email';email.dir='ltr';email.required=true;email.autocomplete='username';emailLabel.append(email);
  let passLabel=el('label','סיסמה חדשה'),wrap=el('span',undefined,'password-field'),pass=el('input');pass.name='password';pass.type='password';pass.dir='ltr';pass.required=true;pass.minLength=8;pass.maxLength=128;pass.autocomplete='new-password';let eye=el('button','👁','password-eye');eye.type='button';eye.setAttribute('aria-label','הצג סיסמה');eye.setAttribute('aria-pressed','false');wrap.append(pass,eye);passLabel.append(wrap);
  f.append(emailLabel,passLabel,el('p','לפחות 8 תווים. מומלץ לבחור סיסמה ייחודית שקשה לנחש.','muted'),el('button','שמירה וכניסה'));
  s.append(f);app.replaceChildren(s);wirePasswordEye(f);
  f.onsubmit=async e=>{e.preventDefault();const b=val(f);try{await api('/activate','POST',{token:activation[1],email:b.email,password:b.password});me=await api('/me');await enter()}catch(e){showError(e)}};return
 }
 try{me=await api('/me');await enter()}catch{
  const f=document.getElementById('login');if(f){wirePasswordEye(f);f.onsubmit=async e=>{e.preventDefault();try{await api('/login','POST',val(f));me=await api('/me');await enter()}catch(e){showError(e)}}}
 }
}

init();
