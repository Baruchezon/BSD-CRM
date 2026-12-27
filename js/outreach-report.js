(function(root){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
async function load(id,from,to){
 if(!id||!from||!to||from>to)throw Error('יש לבדוק את שיוך העסק ואת תאריכי הדוח.');
 const {data,error}=await root.supabaseClient.rpc('bsd_wa_outreach_report',{p_business_id:id,p_from:from,p_to:to});
 if(error||!Array.isArray(data))throw Error('נתוני הפניות היזומות לא נטענו. יש לנסות שוב.');
 return data;
}
function html(rows,en=false){
 if(!rows?.length)return '';
 const desc=en?{prepared:'An anonymous summary message was prepared.',summary:'We sent an anonymous business summary.',followup:'We followed up and offered further information.',contact:'We contacted the buyer about the business.'}:
 {prepared:'הוכנה הודעה עם תקציר אנונימי.',summary:'שלחנו תקציר אנונימי של העסק לעיון.',followup:'חזרנו לקונה כדי לברר אם יש עניין או צורך במידע נוסף.',contact:'פנינו בוואטסאפ בנוגע לעסק.'};
 const states=en?{unverified:'Sending has not been verified.',waiting:'Awaiting a reply.',replied:'A response was recorded. We are reviewing the next step.',meeting:'A meeting was scheduled.',declined:'No further action at this stage.',no_answer:'No answer was recorded.'}:
 {unverified:'השליחה טרם אומתה.',waiting:'טרם תועדה תגובה. אנחנו ממתינים למענה.',replied:'התקבלה תגובה ואנו בודקים את המשך הטיפול.',meeting:'נקבעה פגישה עם הקונה.',declined:'ההתאמה אינה מתאימה להמשך בשלב זה.',no_answer:'הקונה לא ענה לפנייה.'};
 return '<section style="text-align:start;line-height:1.55;margin:12px 0"><h3>'+(en?'Proactive buyer outreach':'פניות יזומות')+'</h3><p>'+
 (rows.some(r=>r.kind==='prepared')?(en?'Buyer outreach and prepared messages.':'פירוט הפניות לקונים והודעות שהוכנו.'):en?'We contacted buyers in our network about your business.':'במסגרת העבודה עם מאגר הקונים שלנו פנינו ישירות לקונים שהעסק עשוי להתאים להם.')+'</p>'+
 rows.map(r=>'<div style="padding:9px 0;border-top:1px solid #bba064;break-inside:avoid"><b>'+esc(en&&!/^[A-Za-z ]+$/.test(r.first_name)?'Buyer':r.first_name)+' · '+
 (r.vip?(en?'VIP client':'לקוח VIP'):(en?'Existing buyer':'קונה קיים'))+' · '+esc(String(r.contact_day).split('-').reverse().join('.'))+'</b>'+
 (Number(r.touches)>1?' · '+Number(r.touches)+(en?' contacts':' פניות'):'')+'<br>'+desc[r.kind]+' '+states[r.progress]+'</div>').join('')+'</section>';
}
function weekly(contacts,en=false,now=new Date()){
 const end=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jerusalem'}).format(now);
 const start=new Date(Date.parse(end)-6*86400000).toISOString().slice(0,10);
 const rows=[];
 for(const c of contacts){
   const notes=(c.notes||[]).filter(n=>n.date>=start&&n.date<=end&&['פנינו','נשלח חומר','הוכנה פנייה'].includes(n.stage)&&n.text?.startsWith('פנייה יזומה ל')).sort((a,b)=>b.date.localeCompare(a.date));
   if(!notes.length)continue;
   const n=notes[0];
   rows.push({contact_day:n.date,first_name:String(c.contact_name||'קונה').trim().split(/\s+/)[0],touches:notes.length,vip:n.text.includes('לקוח VIP'),kind:n.stage==='הוכנה פנייה'?'prepared':n.stage==='נשלח חומר'?'summary':n.text.includes('פנינו שוב')?'followup':'contact',
    progress:n.stage==='הוכנה פנייה'?'unverified':({'ממתינים לתשובה':'waiting','לא מעוניין':'declined','נקבעה פגישה':'meeting','לא ענה':'no_answer'})[c.status]||'replied'});
 }
 return rows.length?'<div class="outreach-card"><b>'+(en?'Last seven days':'שבעת הימים האחרונים')+'</b>'+html(rows,en)+'</div>':'';
}
root.BSDOutreachReport={load,html,weekly,iso};
})(window);
