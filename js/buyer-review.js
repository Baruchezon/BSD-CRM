(function(root){
'use strict';
const journal='bsd_buyer_followups', sent=new Set(['sent','delivered','read']);
const time=s=>Date.parse(s)||0;
const norm=s=>String(s||'').normalize('NFKC').replace(/["'״׳\u0591-\u05bd]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().toLowerCase();
const statusLabels={no:'לא מעוניין',wait:'ביקש זמן לחשוב',yes:'מעוניין',closed:'העסקה נסגרה',hold:'המעקב הוקפא'};
function intent(raw){
 const s=norm(raw);
 if(!s||/[?？]/.test(raw)||/(?:אולי|לא ברור|האם |אם הוא |לא אמר|לא חושב ש|לא בטוחה|לא שולל|לא בהכרח|לא יודע|לא צריך לחשוב|לא בטוח|לא יודע אם|עדיין לא החליט)/.test(s))return '';
 if(/(?:לא (?:מעוני+[ןנ]|מעני+[ןנ]|רלוונטי|מתאי[מם]|רוצה (?:להתקדם|להמשיך|את)|בשביל[יו]|לעניין)|אין (?:לו |לי |לה )?עניין|ויתר(?:ה|תי)? על|ירד(?:ה|תי)? מ|ביקש לא (?:לפנות|לשלוח)|לא לפנות|not interested|no longer interested)/.test(s))return 'no';
 if(/(?:לחשוב|אחשוב|חושב על|שוקל|אחזור אלי|יחזור אלי|לחזור אליו|חוזר אלי|תן לי זמן|בבדיקה|צריך זמן|think about|will get back)/.test(s))return 'wait';
 if(/(?:כן מעוניי?ן|רוצה להתקדם|שינה את דעתו|חזר להתעניין|עדיין מעוניי?ן|^מעוניי?ן$|^הקונה מעוניי?ן$)/.test(s))return 'yes';
 return '';
}
function mentions(text,biz){
 const s=' '+norm(text)+' ';
 return biz.filter(b=>[b.internal_name,b.anon_display_name,b.anonymous_name,b.business_number,b.safe,b.safe?.replace(/^ה/,'')]
   .map(norm).some(x=>x.length>=3&&x!=='עסק'&&['','ב','ל','ה','ו','וב','וה','מ','מה','לה','בה','שה','ש','ול','על ה'].some(p=>s.includes(' '+p+x+' '))));
}
function analyse(biz,events){
 const unknown=[],findings=new Map();
 function record(id,kind,e,excerpt){
   const prev=findings.get(id);
   if(prev?.kind==='no'&&kind!=='yes'&&kind!=='no')return;
   if(kind==='no'&&!e.at&&prev?.kind!=='no'){
     findings.set(id,{kind,at:e.at,source:e.source,excerpt});return;
   }
   if(!prev||time(e.at)>time(prev.at)||time(e.at)===time(prev.at)&&kind==='no')
     findings.set(id,{kind,at:e.at,source:e.source,excerpt});
 }
 for(const e of events){
   if(!e.text)continue;
   for(const line of String(e.text||'').split(/[.;!\n]+|(?:\s+אבל\s+|\s+לעומת זאת\s+)/)){
     const parts=line.split(/[,،]/);
     let prior=[];
     for(const [idx,part] of parts.entries()){
       const kind=intent(part),hit=mentions(part,biz);
       if(kind&&hit.length&&prior.length&&idx>0&&!/^(?:אבל|לעומת)/.test(part.trim()))hit.push(...prior.filter(x=>!hit.includes(x)));
       const scope=hit.length?hit:prior;
       if(kind){
         const id=scope.length===1?scope[0].id:!scope.length?e.business:null;
         if(id&&(!e.business||e.business===id))record(id,kind,e,line.trim());
         else if(unknown.length<25)unknown.push({...e,text:line.trim()});
       }
       prior=hit.length&&!kind?hit:[];
     }
   }
 }
 return {findings,unknown};
}
function history(biz,logs,api,manual){
 const byBusiness=new Map(biz.map(b=>[b.id,[]])),unlinked=[],pending=[];
 const receipts=new Map(api.filter(m=>m.direction==='outbound'&&!m.is_test).map(m=>[m.client_request_id,m]));
 const linked=new Set(logs.map(l=>l.id));
 for(const l of logs){
   const m=receipts.get(l.id),personal=l.channel==='054';
   if(l.decision==='cancelled')continue;
   const success=personal?l.decision==='confirmed':!!m&&sent.has(m.status);
   if(personal&&!l.decision)pending.push(l);
   const state=personal?(success?'אושרה שליחה':'טיוטה שממתינה לאישור'):
     ({read:'נקראה',delivered:'נמסרה',sent:'נשלחה',accepted:'התקבלה אצל הספק',failed:'נכשלה',refused:'נחסמה',sending:'בהעברה לספק',simulated:'הדמיה'}[m?.status]||'אין אישור שליחה');
   const row={success,state,channel:l.channel,text:m?.message_text||l.body,at:m?.sent_at||l.decided_at||l.created_at};
   for(const id of new Set(l.business_ids))byBusiness.get(id)?.push(row);
 }
 const prior=[...api.filter(m=>!m.is_test&&m.direction==='outbound'&&sent.has(m.status)&&!linked.has(m.client_request_id))
      .map(m=>({at:m.sent_at||m.created_at,text:m.message_text||m.media_filename,channel:'077'})),
    ...manual.filter(m=>m.confirmed_sent&&!String(m.template_key||'').startsWith('api:')).map(m=>({at:m.confirmed_at||m.opened_at,text:m.message_text,channel:'054'}))];
 for(const row of prior){
   const matches=mentions(row.text,biz);
   if(matches.length===1&&/יצא לך|מה דעתך|מה קורה|יש חדש|יש התקדמות|מה חשבת|בדקת|מה נשמע לגבי|אשמח לעדכון|להתקדם עם|any update/i.test(row.text)){
     byBusiness.get(matches[0].id).push({...row,success:true,state:'מעקב שזוהה לפי הנוסח'});
   }else unlinked.push(row);
 }
 for(const a of [...byBusiness.values(),unlinked])a.sort((x,y)=>time(y.at)-time(x.at));
 return {byBusiness,pending,unlinked};
}
function draft(name,picks){
 if(!picks.length)return '';
 const items=picks.map(p=>p.label);
 const wait=picks.every(p=>p.kind==='wait'),again=picks.every(p=>p.again);
 const focus=items.length===1?'לגבי '+items[0]+(again||wait?'':' ששלחתי לך'):'לגבי העסקים ששלחתי לך\n'+items.map(v=>'• '+v).join('\n');
 const opening=wait?'אמרת שרצית קצת זמן לחשוב. רציתי לשמוע מה דעתך ':again?'רציתי לחזור אליך ולשמוע אם יש חדש ':'רציתי לשמוע מה דעתך ';
 return 'היי'+(name?' '+name:'')+', מה נשמע?\n'+opening+focus+(items.length===1?(again?'?':'.'):'')+'\n'+
 (items.length===1?'מעניין אותך להתקדם?':'יש משהו שתפס לך את העין?')+' אם חסר לך מידע או שתרצה שנדבר, אני כאן בשמחה.\nברוך';
}
async function read(table,cols,where=q=>q){
 const out=[];
 for(let start=0;start<50000;start+=500){
   let q=where(root.supabaseClient.from(table).select(cols));
   q=table==='bsd_buyer_transfers'?q.order('buyer_id').order('business_id'):q.order('id');
   const {data,error}=await q.range(start,start+499);
   if(error||!Array.isArray(data))throw Error('טעינת הנתונים נכשלה ('+table+'). השליחה נעצרה.');
   out.push(...data);
   if(data.length<500)return out;
 }
 throw Error('לא התקבלה היסטוריה מלאה. השליחה נעצרה.');
}
async function group(table,cols,field,ids,filter=q=>q){
 const out=[];
 for(let i=0;i<ids.length;i+=50)out.push(...await read(table,cols,q=>filter(q.in(field,ids.slice(i,i+50)))));
 return out;
}
const transfers=ids=>read('bsd_buyer_transfers','buyer_id,business_id,sent_at',q=>ids?q.in('buyer_id',ids):q);
const keyOf=r=>r.business_id;
function combine(rows){
 const map=new Map();
 for(const r of rows)if(!map.has(keyOf(r))||time(map.get(keyOf(r)).sent_at)<time(r.sent_at))map.set(keyOf(r),r);
 return [...map.values()].sort((a,b)=>time(b.sent_at)-time(a.sent_at));
}
async function load(buyer){
 const ids=(buyer.members||[buyer]).filter(b=>!b.table||b.table==='leads'&&b.side==='buyer').map(b=>b.id);
 const byBuyer=q=>q.in('buyer_id',ids);
 const calls=filter=>read('phone_calls','id,ai_gist,ai_body,transcript,started_at',q=>filter(q).eq('is_hidden',false).eq('is_test',false));
 const messages=filter=>read('whatsapp_messages','id,lead_id,client_request_id,direction,message_text,media_filename,status,sent_at,created_at,received_at,ambiguous_match,is_test',q=>filter(q).eq('is_test',false));
 const [cards,rows,links,notes,meetings,direct,linked,api,manual,logs,convs]=await Promise.all([
  read('leads','id,first_name,full_name,phone,type,lead_side,is_archived,is_test,phone_wa_active,whatsapp_opt_out_at,whatsapp_opt_in_at,updated_at,notes,intake_conversation_summary,intake_conversation_notes,intake_customer_wants,intake_important_details,meeting_summary,current_business_info',q=>q.in('id',ids)),
  transfers(ids),
  read('matches','id,buyer_id,business_id,counterparty_type,status,status_changed_at,updated_at,buyer_response,notes,meeting_summary,stopped_reason,report_log,last_action,last_action_at',byBuyer),
  read('record_notes','id,note_text,created_at',q=>q.eq('table_name','leads').in('record_id',ids)),
  read('match_meetings','id,business_id,meeting_date,summary_text,decisions,notes,raw_transcript',q=>byBuyer(q).is('deleted_at',null)),
  calls(q=>q.in('lead_id',ids)),Promise.all(ids.map(id=>calls(q=>q.contains('existing_lead_ids',[id])))),
  messages(q=>q.in('lead_id',ids)),
  read('whatsapp_send_log','id,template_key,confirmed_sent,message_text,opened_at,confirmed_at',q=>q.eq('entity_type','lead').in('entity_id',ids)),
  read(journal,'*',byBuyer),
  read('whatsapp_conversations','id',q=>q.eq('record_table','leads').in('record_id',ids).eq('ambiguous',false))
 ]);
 const card=cards.find(c=>c.id===buyer.id),W=root.BSDWhatsApp;
 if(!card||cards.length!==ids.length||card.is_archived||card.is_test||card.type!=='buyer'||card.lead_side==='seller'||
   cards.some(c=>W.normalize077(c.phone)!==W.normalize077(buyer.phone)))throw Error('פרטי הקונה השתנו. יש לרענן את הרשימה.');
 const matches=links.filter(m=>m.counterparty_type!=='broker'),mids=matches.map(m=>m.id);
 const map=new Map(matches.map(m=>[m.id,m.business_id]));
 const sentRows=combine(rows);
 const [businesses,activities,mnotes,changes,extra]=await Promise.all([
  group('businesses','id,internal_name,business_number,anon_display_name,anonymous_name,field,category,subcategory,owner_name', 'id',sentRows.map(keyOf)),
  group('match_activity_log','id,match_id,occurred_at,description,buyer_response,note','match_id',mids,q=>q.is('deleted_at',null)),
  group('record_notes','id,record_id,created_at,note_text','record_id',mids,q=>q.eq('table_name','matches')),
  group('match_status_history','id,match_id,status,changed_at,note','match_id',mids),
  convs.length?messages(q=>q.in('conversation_id',convs.map(c=>c.id)).eq('direction','inbound').is('lead_id',null).is('business_id',null).is('broker_id',null)):[]
 ]);
 if(businesses.length!==sentRows.length)throw Error('לא ניתן לאמת את כל העסקים שנשלחו.');
 const biz=sentRows.map(r=>{
   const b=businesses.find(b=>b.id===r.business_id);
   return {...b,sent:r.sent_at,safe:root.BSDBuyerFollowup.description(b,root.BSDBrokerFollowup.describe)};
 });
 const events=[];
 function add(source,at,business,...parts){
   for(const text of parts)if(text&&!String(text).startsWith('מעקב קונים ·'))events.push({source,at,business,text});
 }
 for(const c of cards)add('כרטיס הקונה',null,null,c.notes,c.meeting_summary,c.intake_conversation_summary,c.intake_conversation_notes,c.intake_customer_wants,c.intake_important_details,c.current_business_info);
 for(const n of notes)add('הערה בכרטיס',n.created_at,null,n.note_text);
 for(const c of new Map([...direct,...linked.flat()].map(c=>[c.id,c])).values())add('שיחה',c.started_at,null,c.ai_gist,c.ai_body,c.transcript);
 for(const m of meetings)add('פגישה',m.meeting_date,m.business_id,m.summary_text,m.decisions,m.notes,m.raw_transcript);
 for(const a of activities)add('פעילות בהתאמה',a.occurred_at,map.get(a.match_id),a.buyer_response,a.note,a.description);
 for(const n of mnotes)add('הערה בהתאמה',n.created_at,map.get(n.record_id),n.note_text);
 for(const h of changes)add('שינוי בהתאמה',h.changed_at,map.get(h.match_id),h.status,h.note);
 for(const m of [...api,...extra])if(m.direction==='inbound'&&!m.ambiguous_match)add('וואטסאפ נכנס',m.received_at||m.created_at,null,m.message_text);
 for(const m of matches){
   add('תגובת הקונה בהתאמה',m.status_changed_at,m.business_id,m.buyer_response,m.notes,m.meeting_summary,m.stopped_reason,m.report_log);
   add('פעולה בהתאמה',m.last_action_at,m.business_id,m.last_action);
   add('סטטוס בהתאמה',m.status_changed_at,m.business_id,m.status);
 }
 const {findings,unknown}=analyse(biz,events.sort((a,b)=>time(a.at)-time(b.at)));
 const {byBusiness,pending,unlinked}=history(biz,logs,api,manual);
 for(const b of biz){
   const lock=matches.find(m=>m.business_id===b.id&&['הקונה לא מעוניין','לא מתאים לקונה','נסגר ללא עסקה','עסקה הושלמה','הוקפא'].includes(m.status));
   b.finding=lock?{kind:lock.status==='הוקפא'?'hold':/נסגר|הושלמה/.test(lock.status)?'closed':'no',source:'סטטוס בהתאמה',excerpt:lock.status,at:lock.status_changed_at}:findings.get(b.id);
   b.locked=['no','closed','hold'].includes(b.finding?.kind);
   b.history=byBusiness.get(b.id);b.count=b.history.filter(h=>h.success).length;
 }
 const blocked=cards.some(c=>c.whatsapp_opt_out_at&&time(c.whatsapp_opt_out_at)>=time(c.whatsapp_opt_in_at));
 return {biz,card,blocked,unknown,pending,unlinked};
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const when=t=>time(t)?new Date(t).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem',day:'2-digit',month:'2-digit',year:'numeric'}):'ללא תאריך';
const stamp=t=>time(t)?when(t)+' · '+new Date(t).toLocaleTimeString('he-IL',{timeZone:'Asia/Jerusalem',hour:'2-digit',minute:'2-digit'}):when(t);
const title=b=>[b.internal_name||b.safe||'עסק',b.business_number].filter(Boolean).join(' · ');
function previous(h){
 return '<details><summary>'+esc([h.state,h.channel,stamp(h.at)].filter(Boolean).join(' · '))+'</summary><div class="br-text">'+esc(h.text||'ללא טקסט')+'</div></details>';
}
function line(b,i){
 const f=b.finding;
 const count=b.count?'פניות שנשלחו · '+b.count:b.history.length?'טרם התקבל אישור שליחה':'טרם תועדה פנייה';
 return '<article class="'+(b.locked?'br-stop':'')+'">'+
 '<label>'+(b.locked?'':'<input type="checkbox" data-i="'+i+'">')+'<strong>'+esc(title(b))+'</strong></label>'+
 '<div>חומר נשלח · '+when(b.sent)+'</div>'+
 (f?'<details><summary class="br-state">'+statusLabels[f.kind]+' · '+esc(f.source)+(f.at?' · '+when(f.at):'')+'</summary><div class="br-text">'+esc(f.excerpt)+'</div></details>':'')+
 '<b class="'+(b.count?'br-ok':'br-new')+'">'+count+'</b>'+b.history.map(previous).join('')+
 (b.locked?'':'<input type="text" aria-label="תיאור להודעה '+esc(title(b))+'" data-desc="'+i+'" maxlength="75" placeholder="הוסף תיאור אנונימי להודעה" value="'+esc(b.safe)+'">')+'</article>';
}
async function save(row){
 const {data,error}=await root.supabaseClient.from(journal).insert(row).select('id').single();
 if(error||data?.id!==row.id)throw Error('שמירת המעקב לא אומתה. ההודעה לא נשלחה. יש לרענן לפני ניסיון נוסף.');
}
async function decide(id,decision){
 const {data,error}=await root.supabaseClient.from(journal).update({decision}).eq('id',id).is('decision',null).select('id,decision').single();
 if(error||data?.decision!==decision)throw Error('לא ניתן לאמת את העדכון בכרטיס. יש לרענן ולבדוק את ההיסטוריה לפני ניסיון נוסף.');
}
async function open(buyer,done){
 if(document.querySelector('dialog.br'))return;
 const W=root.BSDWhatsApp,record={table:'leads',id:buyer.id},d=document.createElement('dialog');
 d.dir='rtl';d.className='br';d.setAttribute('aria-labelledby','br-title');
 d.innerHTML='<div class="br-head"><div><h2 id="br-title">מעקבי קונים</h2><strong></strong> · <bdi dir="ltr"></bdi></div><button data-close>סגור</button></div><div class="br-inner"></div><div role="status"></div>';
 const el=s=>d.querySelector(s),box=el('.br-inner'),info=el('[role=status]');
 let busy=false,changed=false,data,st,dirty=false;
 function lock(value){
   busy=value;el('[data-close]').disabled=value;box.inert=value;
 }
 d.oncancel=e=>{if(busy)e.preventDefault()};
 d.onclose=()=>{d.remove();if(changed)done?.()};
 el('[data-close]').onclick=()=>d.close();
 el('strong').textContent=buyer.full_name||buyer.name;el('bdi').textContent=buyer.phone||'';
 document.body.append(d);d.showModal();
 const check=()=>W.call('status',{record}).catch(()=>null);
 async function refresh(notice=''){
   lock(true);box.replaceChildren();info.textContent='בודק התאמות, שיחות ושליחות קודמות…';
   try{
     [data,st]=await Promise.all([load(buyer),check()]);
     if(!d.open)return;
     const {card,biz,pending,unlinked,unknown}=data;
     d.scrollTop=0;
     el('strong').textContent=card.full_name;el('bdi').textContent=card.phone||'';
     const rawName=String(card.first_name||card.full_name||'').trim().replace(/^(?:מר|גברת|גב׳|ד״ר)\s+/,'');
     const name=/^(?:ללא שם|לא ידוע|לא נמסר|unknown|[+0-9])/i.test(rawName)?'':rawName.split(/\s+/)[0];
     const phone=W.normalize077(card.phone);
     const reason=data.blocked||st?.record?.opted_out?'הפנייה חסומה לפי העדפות הקונה.':
       !st?.ok||!phone||phone!==st.record?.phone?'לא ניתן לאמת את מספר הקונה או את הרשאת הפנייה.':'';
     const apiNote=!st?.configured||st.mode!=='live'||!W.enabled()?'ערוץ 077 אינו פעיל כעת.':
       !st.record?.window_open?'שליחה חופשית דרך 077 זמינה במשך 24 שעות מתשובת הקונה. כרגע אפשר להשתמש בוואטסאפ האישי.':'';
     const heads=pending.map((l,i)=>'<section class="br-pending"><strong>טיוטת 054 · '+stamp(l.created_at)+'</strong><div>'+
       esc(biz.filter(b=>l.business_ids.includes(b.id)).map(title).join(' · '))+'</div><details><summary>הצג טיוטה</summary><div class="br-text">'+esc(l.body)+'</div></details>'+
       '<button class="br-primary" data-confirm="'+i+'">שלחתי בוואטסאפ</button> <button data-cancel="'+i+'">לא שלחתי</button></section>').join('');
     box.innerHTML=heads+
       (unknown.length?'<details class="br-warning"><summary>תגובות בלי שיוך ודאי לעסק · לבדיקה ('+unknown.length+')</summary>'+unknown.map(x=>previous({state:x.source,at:x.at,text:x.text})).join('')+'</details>':'')+
       (unlinked.length?'<details><summary>הודעות וואטסאפ קודמות ללא שיוך ודאי למעקב ('+unlinked.length+')</summary>'+unlinked.map(previous).join('')+'</details>':'')+
       (biz.length?'<div class="br-grid"><section><h3>עסקים שנשלחו · '+biz.length+'</h3><div class="br-list">'+biz.map(line).join('')+'</div></section>'+
       '<section><h3><label for="br-msg">הודעה לקונה</label></h3><div data-count></div><textarea id="br-msg" rows="8" maxlength="1600" dir="auto" placeholder="סמן עסק כדי להכין הודעה"></textarea>'+
       '<button data-reset>צור נוסח מחדש</button><p class="br-hint"></p><div class="br-actions"><button data-personal class="br-primary">פתיחה בוואטסאפ 054</button><button data-api>שליחה דרך 077</button></div>'+
       '<p>'+esc(reason||apiNote||'שליחה דרך 077 דורשת אישור נמען.')+'</p><p>בוואטסאפ האישי יש לשלוח מהחשבון שלך ולחזור לכאן לאישור. רק פניות שתועדו במערכת מוצגות כאן.</p></section></div>':
       '<p>אין בכרטיס תיעוד להעברת עסקים לקונה.</p>')+'<button data-refresh>רענן נתונים</button>';
     info.textContent=notice;
     el('[data-refresh]').onclick=()=>{if(!dirty||root.confirm('לרענן ולוותר על העריכה?'))refresh()};
     for(const btn of box.querySelectorAll('[data-confirm],[data-cancel]'))btn.onclick=async()=>{
       if(busy)return;
       const yes=btn.hasAttribute('data-confirm'),log=pending[Number(btn.dataset.confirm??btn.dataset.cancel)];
       lock(true);
       try{await decide(log.id,yes?'confirmed':'cancelled');changed=true;await refresh(yes?'השליחה נשמרה בכרטיס הקונה.':'הטיוטה לא נספרה כשליחה.')}
       catch(e){info.textContent=e.message}finally{lock(false)}
     };
     if(!biz.length)return;
     const msg=el('textarea'),personal=el('[data-personal]'),api=el('[data-api]');
     const picks=()=>Array.from(box.querySelectorAll('[data-i]:checked'),c=>{
       const i=c.dataset.i,b=biz[i];return {id:b.id,label:el('[data-desc="'+i+'"]').value.trim(),again:b.count>0,kind:b.finding?.kind};
     });
     dirty=false;
     function update(rebuild){
       const list=picks(),missing=list.some(x=>!x.label);
       if(rebuild){msg.value=missing?'':draft(name,list);dirty=false}
       const duplicate=new Set(list.map(x=>norm(x.label))).size<list.length;
       const pendingChoice=pending.some(l=>list.some(p=>l.business_ids.includes(p.id)));
       const hint=!list.length?'סמן עסק אחד או יותר.':missing?'יש למלא תיאור אנונימי לכל עסק שסומן.':duplicate?'יש להבדיל בין תיאורי העסקים.':
        pendingChoice?'לפני פנייה נוספת יש לאשר אם הטיוטה הקודמת נשלחה.':
        !msg.value.trim()?'יש להקליד הודעה.':msg.value.length>1600?'יש לקצר את ההודעה.':'';
       el('[data-count]').textContent='נבחרו '+list.length+' · '+msg.value.length+' מתוך 1600 תווים';
       el('.br-hint').textContent=hint||(st?.record?.language==='en'?'ההודעה תתורגם לאנגלית.':'אפשר לערוך את הנוסח כאן לפני השליחה.');
       personal.disabled=!!(hint||reason);api.disabled=personal.disabled||!!apiNote;
       el('[data-reset]').disabled=!list.length;msg.disabled=!list.length;
     }
     for(const input of box.querySelectorAll('[data-i],[data-desc]')){
       input.onfocus=()=>{input.dataset.original=input.value};
       const tick=input.type==='checkbox';
       input[tick?'onchange':'oninput']=()=>{
         if(dirty&&!root.confirm('שינוי הבחירה או התיאור יחליף את הנוסח שערכת. להמשיך?')){
           if(tick)input.checked=!input.checked;else input.value=input.dataset.original;
           return;
         }
         update(true);
         if(tick&&input.checked){
           const item=input.closest('article'),list=el('.br-list');
           if(item.getBoundingClientRect().bottom>list.getBoundingClientRect().bottom)list.scrollTop=item.offsetTop-list.firstElementChild.offsetTop;
         }
       };
     }
     msg.oninput=()=>{dirty=true;update(false)};
     el('[data-reset]').onclick=()=>{if(!dirty||root.confirm('להחליף את הנוסח שערכת?'))update(true)};
     update(true);
     async function send(via){
       if(busy||(via==='077'?api:personal).disabled)return;
       const list=picks(),text=msg.value.trim(),id=W.uuid();
       const row={id,channel:via,buyer_id:card.id,business_ids:list.map(x=>x.id),body:text};
       lock(true);
       let popup,attempted=false;
       try{
         let choice;
         if(via==='077'){
           choice=await W.pickRecipient(record,{title:'אישור מעקב קונים',phone:'+'+phone,preview:text,window:true});
           if(!choice)return;
           if(choice.status?.mode!=='live'||choice.status.record.phone!==phone)throw Error('מספר היעד אינו תואם לכרטיס או שהערוץ אינו פעיל.');
         }else{
           if(card.phone_wa_active===false&&!root.confirm('המספר '+W.fmtPhone(phone)+' לא סומן בכרטיס לקבלת הודעות בוואטסאפ. וידאת שהקונה מעוניין לקבל בו את הפנייה?'))return;
           popup=root.open('','_blank');
           if(popup)popup.opener=null;
         }
         info.textContent='מאמת את מצב הקונה לפני השליחה…';
         const [latest,verify]=await Promise.all([load(buyer),check()]);
         if(!verify?.ok||verify.record?.phone!==phone||verify.record.opted_out||latest.blocked||
            via==='077'&&(!verify.record.window_open||verify.mode!=='live')||
            row.business_ids.some(id=>{
             const b=latest.biz.find(x=>x.id===id),old=biz.find(x=>x.id===id);
             return !b||b.locked||JSON.stringify(b.history)!==JSON.stringify(old.history)||JSON.stringify(b.finding)!==JSON.stringify(old.finding);
            }))throw Error('המידע השתנה. יש לרענן ולבדוק את הבחירה לפני השליחה.');
         if(via==='054'){
           row.body=await root.BSDLanguage.compose(phone,text,record);
           if(!row.body||row.body.length>1600)throw Error('יש לקצר את נוסח ההודעה.');
           await save(row);changed=true;
           const url='https://wa.me/'+phone+'?text='+encodeURIComponent(row.body);
           if(popup&&!popup.closed)popup.location.href=url;
           else root.location.href=url;
           await refresh('חזור לכאן אחרי השליחה ואשר אותה.');
         }else{
           await save(row);changed=true;attempted=true;
           const result=await W.call('send_text',{...choice.target,client_request_id:id,purpose:'text',language:choice.language,text});
           if(!result?.ok||result.simulated||result.duplicate){
             await refresh('אין אישור שליחה חדש. בדוק את שיחת 077 לפני ניסיון נוסף. '+(result?.error?W.errorText(result.error):''));
             return;
           }
           await decide(id,'submitted');
           await refresh('הבקשה התקבלה אצל הספק. מצב המסירה מופיע בהיסטוריה.');
         }
       }catch(e){
         if(popup&&!popup.closed)popup.close();
         if(attempted)await refresh('יש לבדוק את שיחת 077 לפני ניסיון נוסף. '+e.message);
         else info.textContent=e.message;
       }finally{lock(false)}
     }
     personal.onclick=()=>send('054');api.onclick=()=>send('077');
   }catch(e){info.textContent=e.message;box.innerHTML='<button>נסה שוב</button>';el('.br-inner button').onclick=()=>refresh()}
   finally{lock(false)}
 }
 await refresh();
}
const api={intent,analyse,history,combine,draft,load,transfers,open};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.BSDBuyerReview=api;
})(typeof window==='undefined'?globalThis:window);
