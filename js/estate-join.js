(()=>{
'use strict';
const args=new URLSearchParams(location.hash.slice(1));
history.replaceState(null,'',location.pathname);
const token=args.get('activate')||'',id=args.get('request')||'';
const $=key=>document.getElementById(key),info=$('info'),pw=$('pw');
function generate(){
 const chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@$%*+?';
 pw.value='Aa7!'+Array.from(crypto.getRandomValues(new Uint8Array(20)),v=>chars[v%chars.length]).join('');
 $('saved').checked=false;
}
async function send(form,data){
 const submit=form.querySelector('button.primary');if(submit.disabled)return;
 submit.disabled=true;
 try{
  const res=await fetch('https://zcdlegcvfirwzitfxjcs.supabase.co/functions/v1/matrix-members',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),referrerPolicy:'no-referrer',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(35000)});
  const body=await res.json();
  if(!res.ok||!body.ok){
   info.textContent=({expired:'הקישור אינו תקף או כבר נוצל. יש לבקש הזמנה חדשה מהמנהל.',invalid_activation:'בדקו את הקישור ואת פרטי הטופס.',registration_failed:'החשבון לא הופעל. יש לבדוק עם המנהל אם כבר קיים חשבון.',pending_review:'נדרש בירור של הרשאת הגישה עם המנהל.'})[body.error]||'לא ניתן לאמת את הפעולה. פנו למנהל המערכת.';
   return;
  }
  form.hidden=true;
  info.textContent=body.email?'החשבון הופעל. שם המשתמש שלך הוא '+body.email+'. כעת אפשר להיכנס עם הסיסמה ששמרת.':'אם הכתובת תואמת להזמנה פעילה, יגיע אליך קישור לאימייל. יש להשתמש בו בתוך שעה.';
  form.reset();pw.value='';
 }catch{info.textContent='לא התקבל אישור מהמערכת. יש לבדוק את תיבת הדואר או לפנות למנהל.'}
 finally{submit.disabled=false}
}
if(/^[a-f0-9]{64}$/.test(token)){
 $('activate').hidden=false;info.textContent='שם המשתמש הוא כתובת האימייל שאליה נשלחה ההזמנה. הכנו עבורך סיסמה אישית.';
 generate();
 $('reveal').onclick=()=>{pw.type=pw.type==='password'?'text':'password';$('reveal').textContent=pw.type==='text'?'הסתרה':'הצגה'};
 $('newPass').onclick=generate;pw.oninput=()=>{$('saved').checked=false};
 $('activate').onsubmit=e=>{
  e.preventDefault();
  if(pw.value.trim().length<14||new TextEncoder().encode(pw.value).length>72){info.textContent='בחרו סיסמה עם 14 תווים לפחות ועד 72 בתים.';return}
  send(e.currentTarget,{action:'activate',token,password:pw.value})
 };
}else if(/^[a-f0-9-]{36}$/.test(id)){
 $('verify').hidden=false;info.textContent='אימות כתובת האימייל נדרש לפני הפעלת החשבון.';
 $('verify').onsubmit=e=>{e.preventDefault();send(e.currentTarget,{action:'request',id,email:e.currentTarget.elements.email.value.trim()})};
}else info.textContent='יש לפתוח את הקישור המלא מההזמנה. אם כבר הפעלת את החשבון, אפשר להיכנס למערכת.';
})();
