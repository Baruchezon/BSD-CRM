(function(root){
'use strict';
const titles={none:'ללא גישה',read:'צפייה',edit:'עריכה',admin:'מנהל מערכת'};
const channels={email:'אימייל',office:'וואטסאפ 077',personal:'וואטסאפ אישי'};
const problems={
 denied:'ניהול משתמשים זמין למנהל מערכת פעיל בלבד.',existing:'האימייל כבר רשום. בחרו את המשתמש הקיים ועדכנו את הגישה שלו.',duplicate:'כבר קיימת הזמנה לאימייל הזה. אפשר לשלוח אותה שוב או לבטל אותה.',
 changed:'הפרטים השתנו. רעננו את הרשימה לפני פעולה נוספת.',invalid:'בדקו את השם, האימייל ומספר הטלפון.',phone:'יש להזין טלפון תקין.',
 mismatch:'כתובת האימייל אינה תואמת לחשבון. נדרש אימות פרטי המשתמש.',no_access:'יש לאשר גישה למשתמש פעיל לפני שליחת ההוראות.',
 expired:'ההזמנה אינה פעילה. בטלו אותה וצרו הזמנה חדשה.',email_unconfirmed:'השליחה לא אושרה. יש להמתין דקה בין הודעות אימות ולבדוק את שירות הדואר.',
 window_closed_use_template:'חלון השירות של 077 סגור. יש לבחור באימייל או בוואטסאפ האישי.',opted_out:'הנמען ביקש שלא לקבל הודעות. לא נשלחה הודעה.',
 phone_in_use:'המספר משויך לכרטיס אחר. בדקו את הנמען או בחרו באימייל.',disabled:'ערוץ 077 אינו פעיל.',english_only:'ערוץ 077 מאפשר לנמען הזה הודעות באנגלית בלבד.',
 wa_unconfirmed:'לא התקבל אישור משלוח. בדקו בתיבת 077 לפני ניסיון נוסף.',unconfirmed:'הפעולה לא אומתה. רעננו ובדקו לפני ניסיון נוסף.'
};
const date=v=>new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Jerusalem'});
function phone(v){
 let n=String(v||'').trim().replace(/[ ().-]/g,'');
 if(/^0[23489]\d{7}$|^0[57]\d{8}$/.test(n))n='+972'+n.slice(1);
 if(/^972\d{8,9}$/.test(n))n='+'+n;
 return /^\+[1-9]\d{8,14}$/.test(n)?n:'';
}
function el(host,tag,value='',cls=''){const n=document.createElement(tag);n.className=cls;n.textContent=value;host.append(n);return n}
function button(host,title,act,cls='btn'){const b=el(host,'button',title,cls);b.type='button';b.onclick=act;return b}
function levels(host,value,label){
 const s=el(host,'select');s.setAttribute('aria-label',label);
 for(const k of ['none','read','edit'])s.add(new Option(titles[k],k,false,k===value));return s
}
async function mount(host,{sb,profile,clean,dirty}){
 if(!host)return;
 host.dir='rtl';
 const intro=el(host,'section','','card stack'),head=el(intro,'div','','er spread');
 el(head,'h2','צוות MATRIX');
 const tools=el(head,'div','','er');
 const help=el(intro,'div','','mm-guide');
 for(const [key,desc] of [['read','כל נכסי הצוות ופרטי הקשר'],['edit','גם הוספה, חקר, מסמכים ועדכונים'],['admin','גם אימות נתונים וניהול משתמשים']]){
  const c=el(help,'div');el(c,'strong',titles[key]);el(c,'span',desc);
 }
 el(intro,'small','הגישה מיועדת לצוות פנימי. הסרת גישה ל־MATRIX משאירה את החשבון בקונקט 360. ניהול המערכת שמור למנהלי קונקט 360.');
 const status=el(host,'div','','note');status.setAttribute('role','status');
 const editor=el(host,'form','','card stack');editor.hidden=true;
 const list=el(host,'section','','card stack'),bar=el(list,'div','','er spread'),heading=el(bar,'h2','משתמשים'),search=el(bar,'input');
 search.type='search';search.placeholder='חיפוש שם, אימייל או טלפון';search.setAttribute('aria-label',search.placeholder);
 const area=el(list,'div','','mm-list');
 let info={people:[],pending:[],events:[]},running=false;
 const say=t=>{status.textContent=t;status.hidden=!t};
 async function call(body){
  const {data,error}=await sb.functions.invoke('matrix-members',{body});
  if(error||data?.error||!data){
   let code=data?.error;
   if(!code&&error?.context)try{code=(await error.context.json()).error}catch{}
   throw Error(code||'unconfirmed')
  }
  return data;
 }
 async function action(work){
  if(running||!host.isConnected)return;
  running=true;host.setAttribute('aria-busy','true');host.inert=true;say('בודק ושומר…');
  try{await work()}catch(e){say(problems[e.message]||problems.unconfirmed)}
  finally{running=false;host.inert=false;host.removeAttribute('aria-busy');if(!status.hidden)status.scrollIntoView({block:'nearest'})}
 }
 function close(){editor.reset();editor.hidden=true;editor.replaceChildren();clean()}
 function add(){
  if(!editor.hidden){editor.scrollIntoView({block:'center'});return}
  editor.hidden=false;el(editor,'h2','הוספת משתמש');
  const fields=el(editor,'div','','cols');
  for(const [name,title,type] of [['full_name','שם מלא','text'],['email','אימייל המשמש לכניסה','email'],['phone','טלפון לוואטסאפ, לפי הצורך','tel']]){
   const input=el(el(fields,'label',title),'input');input.name=name;input.type=type;input.required=name!=='phone';input.autocomplete='off';input.maxLength=type==='email'?254:100;
   if(type!=='text')input.dir='ltr';
  }
  const level=levels(el(fields,'label','הרשאה'),'read','הרשאה למשתמש החדש');level.options[0].remove();level.name='level';
  el(editor,'small','החשבון משותף עם קונקט 360. משתמש חדש יקבל תפקיד סוכן בסיסי. ההפעלה נעשית רק לאחר אימות האימייל. המערכת תציע סיסמה חזקה במסך האישי.');
  const controls=el(editor,'div','','er');
  el(controls,'button','שמירה ללא שליחה','primary').type='submit';button(controls,'ביטול',close);
  editor.onsubmit=e=>{
   e.preventDefault();const v=Object.fromEntries(new FormData(editor));
   v.email=v.email.toLowerCase().trim();v.full_name=v.full_name.trim();v.phone=v.phone.trim();
   if(v.full_name.length<2||v.phone&&!phone(v.phone)){say(problems.invalid);return}
   if(info.people.some(m=>m.email?.toLowerCase()===v.email)||info.pending.some(m=>m.email===v.email)){
    search.value=v.email;render();say('האימייל כבר ברשימה. עדכנו הרשאות או שלחו הזמנה מחדש דרך הכרטיס הקיים.');return
   }
   action(async()=>{
    const r=await call({action:'prepare',...v});if(!r.id)throw Error();
    close();search.value=v.email;await reload('נשמרה הזמנה ללא שליחה. בחרו ערוץ לשליחה למשתמש החדש.');
   })
  };
  editor.querySelector('input').focus();say('');
 }
 async function reload(message=''){
  const result=await call({action:'list'});
  if(!host.isConnected)return;
  info=result;render();say(message);
 }
 function deliver(u,existing,channel){
  const recipient=channel==='email'?u.email:phone(u.phone);
  if(!recipient){say(problems.phone);return}
  const instruction=existing?'הוראות כניסה עם הסיסמה הקיימת':'הזמנה להפעלת חשבון באמצעות אימות האימייל';
  const consent=channel==='personal'?'פתיחת טיוטה בוואטסאפ האישי. השליחה תתבצע רק לאחר לחיצה בוואטסאפ.':channel==='office'?'יש לאשר שהנמען הסכים להודעת השירות ממספר 077.':'ההודעה תישלח כעת.';
  if(!confirm([channels[channel]+' · '+instruction,u.full_name||u.email,recipient,'הרשאה · '+titles[u.level],consent].join('\n')))return;
  let popup;
  if(channel==='personal'){popup=window.open('about:blank','_blank');if(popup)popup.opener=null}
  action(async()=>{
   let result;
   try{result=await call({action:'deliver',id:u.id,existing,channel,confirm:recipient,request_id:crypto.randomUUID()})}
   catch(e){popup?.close();throw e}
   let note=result.delivery==='test'?'בוצעה הדמיה בלבד. לא נשלחה הודעה.':'הבקשה התקבלה לשליחה. מסירה לנמען עדיין לא אומתה.';
   if(result.delivery==='prepared'){
    if(!result.link?.startsWith('https://wa.me/'+recipient.slice(1)+'?text=')){popup?.close();throw Error()}
    note='הוכנה טיוטה בוואטסאפ האישי. יש לאשר את השליחה בוואטסאפ.';
    if(popup&&!popup.closed)popup.location.replace(result.link);
    else{say('הדפדפן חסם את הפתיחה. ');const a=el(status,'a','פתיחת הטיוטה בוואטסאפ');a.href=result.link;a.target='_blank';a.rel='noopener noreferrer';return}
   }
   if(!result.logged)note+=' הרישום בהיסטוריה לא אומת.';
   try{await reload(note)}catch{say(note+' רענון הרשימה נכשל.')}
  })
 }
 function render(){
  const term=search.value.toLowerCase().trim();
  const users=[...info.pending.map(u=>({...u,pending:true})),...info.people];
  const items=users.filter(u=>[u.email,u.full_name,u.phone].some(s=>s?.toLowerCase().includes(term))||!term);
  area.replaceChildren();heading.textContent='משתמשים · '+items.length;
  if(!items.length)el(area,'p','לא נמצאו משתמשים.');
  for(const u of items){
   const row=el(area,'article','','mm-person'),top=el(row,'div','','er spread'),title=el(top,'div');
   el(title,'strong',u.full_name||u.email);el(title,'small',[u.email,u.phone].filter(Boolean).join(' · ')).dir='ltr';
   const expired=u.pending&&Date.parse(u.expires_at)<=Date.now(),processing=u.state==='processing';
   const blocked=!u.pending&&u.status!=='active',state=processing?'בתהליך הפעלה':expired?'פג תוקף':u.pending?'ממתין להפעלה':blocked?'חשבון חסום':u.must_change_password?'נדרש שינוי סיסמה':u.level==='none'?'ללא גישה':'פעיל';
   el(top,'b',state,'mm-state');
   const actions=el(row,'div','','er');
   if(u.pending){
    el(actions,'span',titles[u.level]+' · תוקף עד '+date(u.expires_at));
    if(!processing)button(actions,'ביטול הזמנה',()=>{
     if(!confirm('לבטל את ההזמנה של '+u.email+' ולבטל את הקישור שנשלח?'))return;
     action(async()=>{await call({action:'cancel',id:u.id});await reload('ההזמנה בוטלה.')})
    })
   }else if(u.level==='admin')el(actions,'b',titles.admin);
   else if(!blocked||u.level!=='none'){
    const select=levels(actions,u.level,'הרשאה עבור '+u.email);
    const save=button(actions,'שמירת הרשאה',()=>{
     const level=select.value;if(!confirm([u.email,titles[u.level]+' ← '+titles[level],'לאשר את שינוי הגישה ל־MATRIX?'].join('\n')))return;
     action(async()=>{const result=await call({action:'permission',id:u.id,level,previous:u.level});if(result.level!==level)throw Error();await reload('ההרשאה נשמרה. לא נשלחה הודעה.')})
    });
    if(blocked)for(const o of select.options)o.disabled=o.value!=='none';
    save.disabled=true;select.onchange=()=>{save.disabled=select.value===u.level;row.querySelectorAll('.mm-send button').forEach(b=>b.disabled=!save.disabled||b.dataset.unavailable==='yes')};
   }
   if(!expired&&!processing&&!blocked&&!u.must_change_password&&u.level!=='none'&&u.id!==profile.id&&u.email){
    const send=el(row,'div','','er mm-send');el(send,'span',u.pending?'שליחת הזמנה':'שליחת הוראות כניסה');
    for(const k of Object.keys(channels)){
     const b=button(send,channels[k],()=>deliver(u,!u.pending,k));
     if(k!=='email'&&!phone(u.phone)){b.disabled=true;b.dataset.unavailable='yes';b.title='נדרש מספר טלפון תקין'}
    }
   }
   const ev=info.events.find(e=>e.member===u.id&&channels[e.event]);
   const at=u.last_delivery||ev?.at,del=u.delivery||ev?.detail;
   if(at)el(row,'small',[channels[u.channel||ev?.event],del==='prepared'?'הוכנה טיוטה':del==='test'?'הדמיה בלבד':'התקבל לשליחה',date(at)].join(' · '));
  }
 }
 button(tools,'הוספת משתמש',add,'primary');button(tools,'רענון',()=>action(()=>reload()));
 search.oninput=render;
 await action(()=>reload());
}
root.MatrixMembers={mount,phone};
})(globalThis);
