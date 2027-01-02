(function(W){
 'use strict';
 const $=id=>document.getElementById(id), esc=W.esc;
 const phone=p=>'<bdi dir="ltr">'+esc(W.fmtPhone(p))+'</bdi>';
 const name=r=>[r.full_name||r.owner_name||[r.first_name,r.last_name].filter(Boolean).join(' '),r.internal_name].filter(Boolean).join(' · ');
 const types={leads:['full_name'],businesses:['owner_name','internal_name'],brokers:['full_name'],training_leads:['first_name','last_name']};
 // Opening the personal channel never marks a message as sent. The user sends from WhatsApp.
 W.openPersonalMessage=function(phoneValue,message){
   const digits=W.normalize077('+'+String(phoneValue||'').replace(/^\+/,''));
   if(!digits||!String(message||'').trim())return false;
   window.open('https://wa.me/'+digits+'?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');
   return true;
 };
 async function lookup(q){
   const number=W.normalize077(q);
   if(number){
     const r=await W.call('find_recipient',{phone:'+'+number});
     if(!r.ok)throw Error(W.errorText(r.error));
     return r;
   }
   const terms=q.replace(/[^\p{L}\p{N} ]/gu,' ').trim().split(/\s+/).filter(Boolean);
   if(terms.join('').length<2||!/\p{L}/u.test(q))throw Error('יש להזין שם או מספר טלפון מלא ותקין');
   const results=await Promise.all(Object.entries(types).map(async([table,fields])=>{
     const col=table==='businesses'?'owner_phone':'phone';
     let query=window.supabaseClient.from(table).select(['id',...fields,col].join(','));
     query=query.eq('is_archived',false);
     for(const term of terms)query=query.or(fields.map(f=>f+'.ilike.%'+term+'%').join(','));
     const {data,error}=await query.limit(15);
     return {error,records:(data||[]).map(r=>({table,id:r.id,name:name(r),phone:W.normalize077(r[col])}))};
   }));
   return {records:results.flatMap(r=>r.records),partial:results.some(r=>r.error)};
 }
 function compose(open,update,prefill){
   const d=document.createElement('dialog');d.dir='rtl';d.className='wac-new';
   d.setAttribute('aria-label','הודעה חדשה דרך 077');
   d.innerHTML='<div class="wac-row"><strong>הודעה חדשה דרך 077</strong><button type="button" class="btn btn-ghost">סגירה</button></div>'+
     '<form class="wac-row"><input type="search" maxlength="90" placeholder="שם לקוח או מספר טלפון מלא" aria-label="שם או מספר טלפון" required><button class="btn btn-primary">חיפוש</button></form>'+
     '<article role="status"></article><section></section>';
   const results=d.querySelector('article'),panel=d.querySelector('section'),input=d.querySelector('input');
   let seq=0;
   d.querySelector('button').onclick=()=>d.close();
   d.onclose=()=>{++seq;d.remove()};
   input.oninput=()=>{++seq;results.replaceChildren();panel.replaceChildren()};
   d.querySelector('form').onsubmit=async ev=>{
     ev.preventDefault();
     const n=++seq;panel.replaceChildren();results.textContent='מחפש…';
     try{
       const {records,conversation_id,partial,direct:decision}=await lookup(input.value.trim());
       if(n!==seq)return;
       results.textContent=partial?'חלק ממקורות החיפוש לא נטענו. אפשר לנסות לפי מספר מלא.':'';
       const digits=W.normalize077(input.value.trim());
       if(!records.length&&!partial){
         if(digits&&W.isManager()&&decision?.allowed){
           results.textContent=decision.archived_only?'המספר נמצא רק בארכיון. אפשר לשלוח אליו הודעה בלי לשנות את הכרטיס.':
             'אפשר לשלוח למספר הזה בלי לפתוח כרטיס.';
           const direct=document.createElement('button');direct.type='button';direct.className='btn btn-primary';
           direct.textContent='שליחה למספר חופשי';
           direct.onclick=()=>selectDirect(digits);results.append(direct);
         }else if(decision?.reason){
           results.textContent=decision.reason==='phone_in_use'?
             (conversation_id?'המספר משויך לשיחה קיימת. אפשר לפתוח אותה כאן.':'המספר משויך לכרטיס שאינו זמין לשליחה ישירה.'):
             W.errorText(decision.reason);
         }else if(!conversation_id)results.textContent='אין כרטיס או שיחה זמינים.';
       }
       if(conversation_id){
         const b=document.createElement('button');b.className='btn btn-ghost';b.textContent='פתיחת השיחה הקיימת ומענה';
         b.onclick=()=>{d.close();open(conversation_id)};results.append(b);
       }
       for(const r of records){
         const b=document.createElement('button');b.className='btn btn-ghost';
         b.innerHTML=esc(r.name||'ללא שם')+' · '+esc(W.KIND[r.table]||'')+' '+phone(r.phone);
         b.onclick=()=>select(r);results.append(b);
       }
     }catch(e){if(n===seq)results.textContent=e.message}
   };

   async function selectDirect(digits){
     const n=++seq;
     panel.textContent='בודק את המספר ואת אפשרויות השליחה…';
     results.replaceChildren();
     const st=await W.call('direct_status',{phone:'+'+digits}).catch(()=>null);
     if(n!==seq)return;
     if(!st?.ok||st.phone!==digits){panel.textContent=W.errorText(st?.error||'phone_check_failed');return}
     panel.innerHTML='<b>שליחה ישירה למספר '+phone(digits)+'</b>'+
       (st.archived_only?'<p>הכרטיס יישאר בארכיון. מעקב המסירה יופיע בתיבת 077.</p>':'')+
       '<p role="status"></p><label>סוג הודעה<select aria-label="סוג הודעה" style="width:100%"></select></label>'+
       '<section data-fields></section><p data-preview style="white-space:pre-wrap"></p>'+
       '<label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" style="width:22px;height:22px;flex:none"> וידאתי את המספר והנמען ביקש לקבל הודעה זו</label>'+
       '<div class="wac-row"><button type="button" class="btn btn-primary" data-send077>שליחה דרך 077</button><button type="button" class="btn btn-ghost" data-send054>פתיחה בוואטסאפ 054</button></div>';
     const note=panel.querySelector('[role=status]'),sel=panel.querySelector('select'),fields=panel.querySelector('[data-fields]'),preview=panel.querySelector('[data-preview]'),confirm=panel.querySelector('input[type=checkbox]'),go=panel.querySelector('[data-send077]'),personal=panel.querySelector('[data-send054]');
     // The verified payment template belongs only to the payment workflow, never the generic message composer.
     const choices=(st.templates||[]).filter(t=>t.name!=='bsd_payment_request_he');
     sel.add(new Option('הודעה חופשית','text'));
     for(const t of choices)sel.add(new Option(t.description,t.name));
     function explain(){
       const closed=sel.value==='text'&&!st.window_open;
       note.textContent=closed?'077: חלון השירות סגור. בחר תבנית שירות מאושרת או פתח הודעה חופשית ב 054.':(sel.value==='text'?'אפשר לשלוח הודעה חופשית דרך 077 במהלך חלון השירות.':'התבנית המאושרת יכולה להישלח דרך 077 גם מחוץ לחלון השירות.');
       if(!confirm.checked&&!closed)note.textContent+=' יש לאשר את המספר ואת הסכמת הנמען.';
     }
     function valid(){
       const entries=Array.from(fields.querySelectorAll('input,textarea'));
       const ready=!!sel.value&&entries.length>0&&entries.every(el=>el.value.trim());
       const closed=sel.value==='text'&&!st.window_open;
       go.textContent=closed?'בחירת תבנית ל 077':'שליחה דרך 077';
       go.disabled=closed?false:!confirm.checked||!ready;
       personal.disabled=!confirm.checked||!ready;
       const t=choices.find(t=>t.name===sel.value);
       preview.textContent=t?t.body.replace(/\{\{(\d+)\}\}/g,(_,num)=>entries[Number(num)-1]?.value.trim()||'['+(t.params[Number(num)-1]?.label||'')+']'):(entries[0]?.value||'');
       explain();
     }
     let draftText=prefill?.phone===digits?String(prefill.text||''):'';
     function draw(){
       fields.replaceChildren();confirm.checked=false;
       if(sel.value==='text'){
         const label=document.createElement('label');label.textContent='תוכן ההודעה';
         const area=document.createElement('textarea');area.rows=4;area.maxLength=1600;area.placeholder='כתוב הודעה';area.value=draftText;label.append(area);fields.append(label);
       }else{
         const t=choices.find(t=>t.name===sel.value);
         for(const param of t?.params||[]){
           const label=document.createElement('label');label.textContent=param.label;
           const entry=document.createElement('input');entry.type='text';entry.maxLength=param.max;entry.dataset.k=param.key;entry.placeholder=param.example||'';
           label.append(entry);fields.append(label);
         }
       }
       valid();
     }
     sel.onchange=draw;fields.oninput=()=>{if(sel.value==='text')draftText=fields.querySelector('textarea')?.value||'';confirm.checked=false;valid()};confirm.onchange=valid;draw();
     let busy=false,finished=false;
     const requestId=W.uuid();
     personal.onclick=()=>{
       if(busy||finished||n!==seq||personal.disabled||!confirm.checked)return;
       if(st.language==='en'&&/[\u0590-\u05ff]/.test(preview.textContent)){note.textContent='לנמען זה יש לכתוב הודעה באנגלית בלבד.';return}
       if(W.openPersonalMessage(digits,preview.textContent))note.textContent='התבקשה פתיחת וואטסאפ 054. בחר את החשבון האישי ולחץ שליחה שם. ההודעה לא נשלחה מהמערכת.';
     };
     go.onclick=async()=>{
       if(busy||finished||n!==seq||go.disabled)return;
       if(sel.value==='text'&&!st.window_open){
         if(choices.length){sel.value=choices[0].name;draw();}else note.textContent='אין כרגע תבנית מתאימה. אפשר לשלוח דרך 054 או אחרי שהלקוח יכתוב ל 077.';
         return;
       }
       if(!confirm.checked)return;
       const payload={phone:'+'+digits,confirmed_phone:'+'+digits,confirmed_service:true,client_request_id:requestId};
       if(sel.value==='text')payload.text=fields.querySelector('textarea').value.trim();
       else{payload.template=sel.value;payload.values=Object.fromEntries(Array.from(fields.querySelectorAll('input')).map(e=>[e.dataset.k,e.value.trim()]));}
       busy=true;Array.from(panel.querySelectorAll('input,textarea,select,button')).forEach(el=>el.disabled=true);input.disabled=true;
       note.textContent='שולח וממתין לאישור מהספק…';
       const reply=await W.call('send_direct',payload).catch(()=>({ok:false,error:'network'}));
       if(reply?.ok&&!reply.simulated&&!reply.duplicate){
         d.close();await update();return;
       }
       const uncertain=reply?.duplicate||['uncertain','network','bad_response'].includes(reply?.error);
       note.textContent=W.errorText(reply?.duplicate?'duplicate':reply?.error||'send_failed')+(uncertain?' בדוק במעקב מסירה לפני ניסיון נוסף.':'');
       input.disabled=false;finished=true;busy=false;
       note.textContent+=' כדי להתחיל הודעה חדשה יש לבצע חיפוש מחדש. לא תתבצע שליחה חוזרת אוטומטית.';
       // New request only after a fresh lookup, never quietly retry an uncertain message.
     };
   }

   async function select(r){
     const n=++seq,record={table:r.table,id:r.id};
     panel.textContent='בודק את אפשרויות השליחה…';
     const initial=await W.call('status',{record}).catch(()=>null);
     if(n!==seq)return;
     if(!initial?.ok||!initial.record){panel.textContent=W.errorText(initial?.error||'phone_check_failed');return}
     const saved=initial.record;
     if(saved.opted_out){panel.textContent=W.errorText('opted_out');return}
     results.replaceChildren();
     panel.innerHTML='<b>'+esc(r.name||saved.name)+'</b><label>מספר לשליחה זו בלבד<input dir="ltr" type="tel" autocomplete="off"></label>'+
       '<p role="status"></p><textarea rows="4" maxlength="1600" aria-label="תוכן ההודעה" placeholder="מה לכתוב ללקוח?" hidden></textarea>'+
       '<div class="wac-row"><button type="button" class="btn btn-primary" hidden>שליחה דרך 077</button>'+
       '<button type="button" class="btn btn-ghost" hidden>פתיחה בוואטסאפ 054</button>'+
       '<button type="button" class="btn btn-ghost" hidden>בחירת תבנית מאושרת</button></div>';
     const tel=panel.querySelector('input'),note=panel.querySelector('p'),body=panel.querySelector('textarea'),[go,personal,tpl]=panel.querySelectorAll('button');
     tel.value=(r.phone||saved.phone)?'+'+(r.phone||saved.phone):'';
     if(prefill?.phone===r.phone)body.value=String(prefill.text||'');
     const invite=document.createElement('button');invite.className='btn btn-ghost';invite.type='button';invite.hidden=true;
     invite.textContent='העתקת קישור לפתיחת שיחה עם 077';
     invite.onclick=async()=>{
       const url='https://wa.me/972774446707';
       try{await navigator.clipboard.writeText(url);invite.textContent='הקישור הועתק. הלקוח יוכל לכתוב ל 077'}catch{window.prompt('קישור לפתיחת שיחה עם 077',url)}
     };
     panel.append(invite);
     let timer,rev=0,verified,verifiedLanguage='he',canText077=false,canTemplate077=false;
     function check(immediate){
       const i=++rev,digits=W.normalize077(tel.value);
       clearTimeout(timer);verified=null;canText077=canTemplate077=false;go.hidden=body.hidden=personal.hidden=tpl.hidden=invite.hidden=true;
       if(!digits){note.textContent=W.errorText('bad_phone');return}
       note.textContent='בודק את היעד…';
       timer=setTimeout(async()=>{
         if(n!==seq)return;
         const st=digits===saved.phone?initial:await W.call('status',{record,phone:'+'+digits,check_phone:true,checked_card_phone:saved.phone||null}).catch(()=>null);
         if(i!==rev||n!==seq)return;
         const dest=st?.record;
         if(!st?.ok||dest?.phone!==digits){note.textContent=W.errorText(st?.error||'phone_check_failed');return}
         if(dest.opted_out){note.textContent=W.errorText('opted_out');return}
         verified=digits;verifiedLanguage=dest.language;
         const available=st.configured&&(st.mode==='live'||(st.mode==='dry_run'&&st.test_allowed));
         canText077=!!(available&&dest.window_open);
         canTemplate077=!!(available&&dest.language!=='en');
         body.hidden=personal.hidden=go.hidden=false;
         go.textContent=canText077?'שליחה דרך 077':(canTemplate077?'בחירת תבנית ל 077':'בדיקת זמינות 077');
         tpl.hidden=!(canText077&&canTemplate077);invite.hidden=canText077;
         note.textContent=!available?'077 אינו זמין לנמען כרגע. אפשר לפתוח הודעה ב 054.':canText077?'אפשר לכתוב הודעה חופשית עד '+(W.delivery?.time(dest.window_closes_at)||'סיום החלון'):
           'חלון השירות של 077 סגור. אפשר לבחור תבנית מאושרת או לפתוח הודעה חופשית דרך 054.';
         if(available&&!canText077&&dest.language==='en')note.textContent='אין כרגע תבנית ידנית באנגלית. אפשר לפתוח הודעה ב 054 או להמתין להודעה מהלקוח.';
         else if(available&&!canText077&&!dest.opt_in)note.textContent+=' שליחה בתבנית כפופה להסכמת הנמען.';
       },immediate?0:350);
     }
     tel.oninput=()=>check(false);check(true);
     async function submit(template){
       if(!verified||verified!==W.normalize077(tel.value))return;
       if(!template&&!body.value.trim()){body.focus();return}
       const target={record,phone:'+'+verified};
       // The common final confirmation validates the actual destination again, including corrections.
       d.onclose=null;d.hidden=true;d.close();
       try{
         const sent=template?await W.templateDialog(target):await W.sendPackage(record,'text',{phone:target.phone,text:body.value.trim()});
         if(sent){d.remove();await update();return}
       }catch(e){W.toast(e.message)}
       d.hidden=false;d.onclose=()=>{++seq;d.remove()};d.showModal();check(true);
     }
     go.onclick=()=>{
       if(canText077)submit(false);
       else if(canTemplate077)submit(true);
       else note.textContent='077 אינו זמין להודעה זו. אפשר לפתוח אותה ב 054 או לבקש מהנמען לכתוב ל 077.';
     };
     tpl.onclick=()=>submit(true);
     personal.onclick=()=>{
       if(!verified||verified!==W.normalize077(tel.value)||!body.value.trim()){note.textContent='יש לאמת מספר ולכתוב הודעה.';return}
       if(verifiedLanguage==='en'&&/[\u0590-\u05ff]/.test(body.value)){note.textContent='לנמען זה יש לכתוב הודעה באנגלית בלבד.';return}
       if(!window.confirm('האם וידאת את המספר ואת הסכמת הנמען לפתיחת הודעה ב 054?'))return;
       if(W.openPersonalMessage(verified,body.value.trim()))note.textContent='התבקשה פתיחת וואטסאפ 054. יש ללחוץ שליחה בוואטסאפ האישי. לא נשלחה הודעה מהמערכת.';
     };
   }
   document.body.append(d);d.showModal();
   if(prefill){
     const digits=W.normalize077("+"+prefill.phone);
     if(digits){input.value="+"+digits;
       if(Object.hasOwn(types,prefill.table)&&prefill.id)select({table:prefill.table,id:prefill.id,phone:digits,name:prefill.name});
       else d.querySelector("form").requestSubmit();
     }
   }
 }
 W.openListComposer=function(target){
   if(!W.enabled())return;
   compose(id=>window.open("whatsapp-inbox.html?c="+encodeURIComponent(id),"_blank","noopener,noreferrer"),async()=>{},target);
 };
 window.initWaCenter=function(state,openConv,refresh){
   let view='',seq=0,limit=60;
   const list=$('waBoard'),grid=document.querySelector('#waMain .wa-grid');
   function setView(v,cid,replace=true){
     ++seq;view=v;limit=60;state.openId=null;
     grid.hidden=v!=='chats';list.hidden=!grid.hidden;
     if(grid.hidden)$('waThread').innerHTML='<div class="empty-msg">בחרו שיחה מהרשימה</div>';
     for(const b of document.querySelectorAll('[data-wa-view]'))b.setAttribute('aria-pressed',String(v===b.dataset.waView));
     if(replace)history.replaceState(null,'',cid?'?c='+encodeURIComponent(cid):'?view='+v);
   }
   async function open(id){
     setView('chats',id);await openConv(id);
     if(state.openId===id&&window.innerWidth<=820)$('waThread').scrollIntoView({block:'start'});
   }
   async function board(){
     if(view==='chats')return;
     const n=++seq,incoming=view==='received';
     const {data,error}=await window.supabaseClient.from('whatsapp_messages')
       .select('id,conversation_id,phone_e164,direction,message_type,message_text,template_name,status,error_code,created_at,received_at,sent_at,delivered_at,read_at,failed_at,media_filename,is_test')
       .eq('direction',incoming?'inbound':'outbound').eq('is_test',false)
       .order('created_at',{ascending:false}).order('id',{ascending:false}).range(0,limit);
     if(n!==seq)return;
     if(error){list.textContent='טעינת ההודעות נכשלה. יש לרענן את הרשימה.';return}
     const rows=data||[];
     list.innerHTML=rows.slice(0,limit).map(m=>{
       const c=state.list.find(c=>c.id===m.conversation_id);
       const unread=incoming&&c?.unread_count>0&&(!c.last_read_at||Date.parse(m.created_at)>Date.parse(c.last_read_at));
       return '<article class="wac-item"><div class="wac-row"><strong>'+esc(c?.record_label||c?.profile_name||'מספר ללא שם')+' '+phone(m.phone_e164)+'</strong>'+
         (unread?'<b class="wac-badge">חדש</b>':'')+'<small>'+esc(W.delivery.time(m.received_at||m.created_at))+'</small></div>'+
         '<div class="wac-text">'+esc(m.message_text||m.media_filename||m.template_name||'הודעת מדיה')+'</div>'+
         (incoming?'':W.delivery.line(m))+(m.conversation_id?'<button type="button" data-wa-chat="'+esc(m.conversation_id)+'" class="btn btn-ghost">פתיחת שיחה ומענה</button>':'')+'</article>';
     }).join('')||'<div class="empty-msg">'+(incoming?'אין הודעות נכנסות':'אין הודעות יוצאות')+'</div>';
     if(rows.length>limit)list.insertAdjacentHTML('beforeend','<button class="btn btn-ghost" data-wa-more>הודעות קודמות</button>');
   }
   list.onclick=e=>{
     const id=e.target.closest('[data-wa-chat]')?.dataset.waChat;
     if(id)open(id);
     else if(e.target.closest('[data-wa-more]')){limit+=60;board()}
   };
   for(const b of document.querySelectorAll('[data-wa-view]'))b.onclick=()=>{
     if(view===b.dataset.waView){refresh(true);return}
     if($('waText')?.value&&!confirm('לעזוב את השיחה ולוותר על הטיוטה?'))return;
     setView(b.dataset.waView);list.textContent='טוען…';refresh(false);
   };
   $('waNew').onclick=()=>compose(open,()=>refresh(true));
   const q=new URLSearchParams(location.search),id=q.get('c'),v=q.get('view');
   setView(id?'chats':v==='delivery'||v==='chats'?v:'received',id,false);
   if(v==='new'&&!id)$('waNew').click();
   return {board,open};
 };
})(window.BSDWhatsApp);
