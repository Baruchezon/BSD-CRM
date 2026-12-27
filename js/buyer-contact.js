/* Buyer contact from a known buyer/business pair. Never infer a deal from a phone. */
(function(root){
'use strict';
async function open({buyerId,businessId,phone,name,subject,text,channel}){
 if(document.querySelector('dialog[data-buyer-contact]'))return;
 const db=root.supabaseClient,W=root.BSDWhatsApp,record={id:buyerId,table:'leads'};
 const d=document.createElement('dialog');d.dir='rtl';d.dataset.buyerContact='';
 d.style.cssText='width:min(94vw,530px);max-height:92dvh;overflow:auto;margin:auto;background:white;color:#10233c;border:2px solid #caa551;padding:18px;border-radius:15px;font:18px/1.5 Arial';
 d.innerHTML='<strong></strong><p></p><label>הודעה לקונה<textarea rows="6" maxlength="1600" style="width:100%;box-sizing:border-box;padding:10px;font:18px/1.45 Arial;background:white;color:#10233c"></textarea></label><div role="status"></div><div data-actions></div>';
 const q=s=>d.querySelector(s),status=q('[role=status]'),msg=q('textarea'),buttons=q('[data-actions]');
 const n=W.normalize077(phone),first=String(name||'').trim().split(/\s+/)[0];
 q('strong').textContent=[name,phone].filter(Boolean).join(' · ');
 q('p').textContent='לתיעוד פנימי בלבד · '+subject;
 msg.value=text??('היי'+(first&&/^[א-תa-zA-Z׳״]+$/.test(first)?' '+first:'')+', מה שלומך?\nחשבתי עליך בהקשר לעסק שעשוי להתאים לך. מעניין אותך לשמוע פרטים?\nברוך');
 let busy=false,finished=false;
 function lock(on){busy=on;buttons.inert=on;msg.readOnly=on||finished}
 d.oncancel=e=>{if(busy)e.preventDefault()};d.onclose=()=>d.remove();
 document.body.append(d);d.showModal();
 function button(label,fn){
   const b=document.createElement('button');b.type='button';b.textContent=label;
   b.style.cssText='font:bold 17px Arial;background:#125e4c;color:white;padding:12px;margin:6px 0 0 6px;border:0;border-radius:9px;cursor:pointer';b.onclick=fn;buttons.append(b);
 }
 const close=()=>button('סגירה',()=>d.close());
 async function confirmLog(id,decision){
   if(busy)return;
   lock(true);
   try{
     const r=await db.from('bsd_buyer_followups').update({decision}).eq('id',id).is('decision',null).select('id').single();
     if(r.error||r.data?.id!==id){
       const current=await db.from('bsd_buyer_followups').select('decision').eq('id',id).maybeSingle();
       if(current.error||current.data?.decision!==decision)throw Error();
     }
     buttons.replaceChildren();close();
     status.textContent=decision==='cancelled'?'הטיוטה בוטלה.':(decision==='submitted'?'הבקשה התקבלה אצל הספק. ':'')+'הפנייה נרשמה בכרטיס הקונה ובהתאמות.';
     if(decision!=='cancelled')root.dispatchEvent(new CustomEvent('bsd:buyer-deal-sent',{detail:{buyer:buyerId,business:businessId}}));
   }catch{status.textContent='לא ניתן לאמת את התיעוד. יש לבדוק במעקבי קונים לפני ניסיון נוסף.'}finally{lock(false)}
 }
 async function send(via){
   const body=msg.value.trim();
   if(busy||finished||!n)return;
   if(!body){status.textContent='יש לכתוב הודעה.';return}
   lock(true);status.textContent='בודק את פרטי הנמען…';
   let popup,attempted=false;
   try{
     if(via==='054'){
       popup=root.open('','_blank');if(!popup)throw Error('יש לאפשר פתיחת חלון לוואטסאפ.');popup.opener=null;
     }
     const state=await W.call('status',{record,phone:'+'+n,check_phone:true,checked_card_phone:n});
     if(!state?.ok||state.record?.phone!==n||state.record.opted_out||state.record.corrected)throw Error('לא ניתן לאמת את הנמען או את הרשאת הפנייה.');
     let choice;
     if(via==='077'){
       choice=await W.pickRecipient(record,{title:'פנייה יזומה לקונה',phone:'+'+n,preview:body,window:true});
       if(!choice){status.textContent='השליחה בוטלה.';return}
       if(choice.status?.mode!=='live'||!choice.status.record.window_open||choice.status.record.phone!==n)throw Error('קו 077 אינו זמין לנמען זה כרגע.');
     }
     const content=via==='054'?await root.BSDLanguage.compose(n,body,record):body;
     const id=W.uuid(),row={id,channel:via,buyer_id:buyerId,business_ids:[businessId],body:content,contact_kind:'contact'};
     const saved=await db.from('bsd_buyer_followups').insert(row).select('id').single();
     if(saved.error||saved.data?.id!==id)throw Error('לא ניתן לשמור את פרטי הפנייה. ההודעה לא נשלחה.');
     if(via==='054'){
       popup.location.href='https://wa.me/'+n+'?text='+encodeURIComponent(content);
       finished=true;buttons.replaceChildren();button('שלחתי בוואטסאפ',()=>confirmLog(id,'confirmed'));button('לא שלחתי',()=>confirmLog(id,'cancelled'));close();
       status.textContent='אחרי השליחה יש לאשר כאן או במעקבי קונים.';return;
     }
     attempted=true;
     const res=await W.call('send_text',{...choice.target,client_request_id:id,text:body,purpose:'text',language:choice.language,confirmed_service:true},{deferReceipt:true});
     if(!res?.ok||!res.id||res.simulated||res.duplicate||['failed','refused','uncertain'].includes(res.message_status))throw Error();
     finished=true;buttons.replaceChildren();close();lock(false);await confirmLog(id,'submitted');
   }catch(e){
     if(popup&&!popup.closed)popup.close();
     if(attempted){finished=true;buttons.replaceChildren();close()}
     status.textContent=attempted?'אין אישור שליחה. יש לבדוק את שיחת 077 לפני ניסיון חוזר.':e.message;
   }finally{lock(false)}
 }
 if(!channel||channel==='054')button('פתיחה בוואטסאפ 054',()=>send('054'));
 if(!channel||channel==='077')button('שליחה דרך 077',()=>send('077'));
 close();if(!n)status.textContent='אין מספר תקין לקונה.';
}
root.BSDBuyerContact={open};
})(window);
