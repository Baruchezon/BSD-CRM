// One receipt display for the inbox, cards, quick sends and contract editor.
(function(W){
 'use strict';
 if(!W||W.delivery)return;
 const titles={sending:'בהעברה לספק',accepted:'התקבלה אצל הספק',sent:'נשלחה, ממתינה לאישור מסירה',delivered:'נמסרה',read:'נקראה',failed:'נכשלה',uncertain:'אין אישור מהספק',refused:'השליחה נחסמה',simulated:'הדמיה בלבד'};
 const fmt=new Intl.DateTimeFormat('he-IL',{timeZone:'Asia/Jerusalem',day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 function time(value){return value&&Number.isFinite(Date.parse(value))?fmt.format(new Date(value)):''}
 function describe(m,now=Date.now()){
   const s=m.status,pending=!m.is_test&&['sending','accepted','sent','uncertain'].includes(s);
   const delayed=pending&&now-Date.parse(m.created_at)>=120000;
   const title=(m.is_test?'בדיקה · ':'')+(titles[s]||'המצב אינו ידוע')+(delayed?' · חלפו שתי דקות ללא אישור מסירה':'');
   const timeline=[['בקשה',m.created_at],['רישום שליחה',s==='uncertain'?null:m.sent_at],['אישור מסירה',m.delivered_at],['אישור קריאה',m.read_at],['כישלון',m.failed_at]]
     .filter(([,v])=>time(v)).map(([name,v])=>name+' '+time(v)).join(' · ');
   const color=delayed||['failed','refused','uncertain'].includes(s)?'#a22716':s==='read'?'#104daf':s==='delivered'?'#046040':'#805000';
   return {title,timeline,color,pending,delayed};
 }
 const esc=W.esc;
 function detail(m){
   const d=describe(m);
   return '<strong style="color:'+d.color+'">'+esc(d.title)+'</strong>'+(m.error_code?' · קוד '+esc(m.error_code):'')+
     '<div style="font-size:14px;color:#344663;line-height:1.6">'+esc(d.timeline)+'</div>';
 }
 function line(m){
   return '<div data-wa-line="'+esc(m.id)+'" style="font:16px/1.5 Arial;background:#fff;padding:7px;border-radius:9px;white-space:normal;overflow-wrap:anywhere">'+
     '<bdi dir="ltr">'+esc(W.fmtPhone(m.phone_e164))+'</bdi> · '+detail(m)+
     (!m.is_test&&!['refused','simulated'].includes(m.status)?'<button type="button" style="background:#e2edff;color:#152e54;font:bold 15px Arial;min-height:39px;padding:6px 12px;border:0;border-radius:9px;cursor:pointer" data-wa-verify="'+esc(m.id)+'">בדיקה מול הספק</button>':'')+'</div>';
 }
 function checkText(r){
   const when=time(r.checked_at);
   if(r.check==='verified')return 'אומת מול Twilio בשעה '+when;
   if(r.check==='local')return 'עודכן לפי הרישום במערכת · '+when;
   if(r.check==='conflict'||r.check==='not_saved')return 'יש פער ברישום. הדיווח הישיר של Twilio הוא '+(titles[r.provider_status]||'לא ידוע')+' · '+when;
   return 'לא התקבל אימות ישיר. מוצג המידע האחרון במערכת.';
 }
 function track(id,request=W.call,verify=false){
   const d=document.createElement('dialog');d.dir='rtl';d.className='wa077-check';
   d.style.cssText='width:min(435px,94vw);max-height:90dvh;overflow:auto;background:white;color:#142942;padding:20px;box-sizing:border-box;font:17px/1.5 Arial;border:none;border-radius:16px;box-shadow:0 10px 80px #0005;margin:auto';
   d.setAttribute('aria-label','בדיקת מסירה בוואטסאפ 077');
   d.innerHTML='<strong>מעקב מסירה · 077</strong><section style="padding-block:12px" aria-live="polite"></section>'+
     '<div role="status">בודק את מצב ההודעה…</div><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px">'+
     '<button type="button" style="font:inherit;border-radius:10px;padding:10px;background:#07674d;color:white;border:0" disabled>בדיקה מול הספק</button>'+
     '<button type="button" style="font:inherit;border-radius:10px;padding:10px;background:#e7edf6;color:#163354;border:0">סגירה</button></div>'+
     '<a style="display:block;color:#174c95;margin-top:14px" href="'+(request===W.call?'':'../BSD-CRM/')+'whatsapp-inbox.html?view=delivery" target="_blank" rel="noopener">כל ההודעות היוצאות</a>';
   const box=d.querySelector('section'),note=d.querySelector('[role=status]'),[check,close]=d.querySelectorAll('button');
   let timer,busy=false,auto=false,last=null,tries=0;
   async function update(direct){
     if(busy||!d.open)return;
     clearTimeout(timer);
     if(document.hidden&&!direct){timer=setTimeout(()=>update(false),5000);return}
     busy=check.disabled=true;
     if(direct)note.textContent='בודק ישירות מול Twilio…';
     try{
       const r=await request('delivery_status',{message_id:id,verify:direct});
       if(!d.open)return;
       if(!r?.ok||r.message?.id!==id)throw Error();
       const m=r.message,info=describe(m);tries=0;
       box.innerHTML='<div>יעד <bdi dir="ltr">'+esc(W.fmtPhone(m.phone_e164))+'</bdi></div>'+detail(m);
       if(direct){last=r;if(info.delayed)auto=true}
       note.textContent=checkText(last&&last.message.status===m.status?last:r);
       check.disabled=!r.can_verify;
       for(const el of document.querySelectorAll('[data-wa-line]'))if(el.dataset.waLine===id)el.outerHTML=line(m);
       if(info.pending){
         if(info.delayed&&!auto&&r.can_verify&&!direct){auto=true;timer=setTimeout(()=>update(true),50)}
         else timer=setTimeout(()=>update(false),info.delayed?15000:5000);
       }
     }catch{
       note.textContent='לא ניתן לאמת את המצב כרגע. יש לבדוק לפני שליחה חוזרת.';
       check.disabled=false;
       if(++tries<3)timer=setTimeout(()=>update(false),8000);
     }finally{busy=false}
   }
   check.onclick=()=>update(true);close.onclick=()=>d.close();
   d.onclose=()=>{clearTimeout(timer);d.remove()};
   document.body.append(d);d.showModal();update(verify);
 }
 function afterSend(r,request){
   if(!r?.id||r.simulated||r.duplicate||!r.ok)return false;
   setTimeout(()=>track(r.id,request),0);return true;
 }
 W.delivery={track,describe,checkText,line,time,afterSend};
 document.addEventListener?.('click',event=>{
   const b=event.target.closest?.('[data-wa-verify]');
   if(b)track(b.dataset.waVerify,W.call,true);
 });
})(window.BSDWhatsApp);
