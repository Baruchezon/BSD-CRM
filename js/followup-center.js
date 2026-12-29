(function(root){
'use strict';
const $=id=>document.getElementById(id),ACTIVE='נשלח הסכם לחתימה',SIGNED='יש הסכם חתום',TZ='Asia/Jerusalem';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formatDate=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'});
function dateKey(v=new Date()){if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v))return v;let d=new Date(v);if(!Number.isFinite(d.getTime()))return '';let p=Object.fromEntries(formatDate.formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day}
function shift(day,n){let d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return dateKey(d)}
function rangeFor(days,today=dateKey()){return {from:shift(today,1-days),to:today}}
function validDay(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v}
function followupBlocked(c,today){return c?.agreement_mode==='stopped'||(c?.agreement_mode==='paused'&&c.agreement_until>today)||!!c?.review_after&&c.review_after>today||c?.followup_status==='לא מעוניין'}
function dueMember(r,controls,today){
 if(!r||r.is_archived||r.do_not_call||followupBlocked(controls(r),today))return null;
 return members(r).filter(m=>m.table==='leads'&&!m.is_archived&&!m.is_test&&!m.do_not_call&&validDay(m.next_call_due)&&m.next_call_due<=today&&!followupBlocked(controls(m),today)).sort((a,b)=>a.next_call_due.localeCompare(b.next_call_due)||key(a).localeCompare(key(b)))[0]||null;
}
function dueCallRows(rows,controls,today){return rows.map(r=>({r,target:dueMember(r,controls,today)})).filter(x=>x.target).sort((a,b)=>a.target.next_call_due.localeCompare(b.target.next_call_due)||key(a.r).localeCompare(key(b.r))).map(x=>({...x.r,dueTarget:x.target}))}
function actionableTasks(tasks,hidden,linked,controls,today,range){
 const due=[],history=[],future=[];
 for(const t of tasks){if(hidden(t)||!validDay(t.due_date)||t.status!=='פתוחה')continue;const r=linked(t);
  if(r&&(r.is_archived||r.do_not_call||followupBlocked(controls(r),today)))continue;
  if(t.due_date<=today)due.push(t);else if(within(t.due_date,range))history.push(t);else if(t.due_date<=shift(today,6))future.push(t);
 }
 return {due:due.sort((a,b)=>a.due_date.localeCompare(b.due_date)),history,future};
}
function calendarStale(sync,now=Date.now()){const timestamp=Date.parse(sync?.synced_at||'');return !Number.isFinite(timestamp)||!!sync?.error||timestamp>now||now-timestamp>90*60000}
function rollingRange(mode,range,today){return mode==='custom'?range:rangeFor(Number(mode),today)}
function within(v,r){let d=v?dateKey(v):'';return !!d&&d>=r.from&&d<=r.to}
const nice=v=>v?dateKey(v).split('-').reverse().join('.'):'לא תועד';
const hh=v=>v?new Date(v).toLocaleTimeString('he-IL',{timeZone:TZ,hour:'2-digit',minute:'2-digit'}):'';
const key=r=>r.table+':'+r.id;
const V=typeof module==='object'&&module.exports?require('./followup-visibility.js'):root.BSDFollowupVisibility;
const statuses={not_contacted:'טרם נוצר קשר',no_answer:'אין מענה',spoken:'שוחחנו',awaiting_answer:'ממתין לתשובה',contact_established:'נוצר קשר',contacted_followup:'שוחחנו וממתינים',meeting_set:'נקבעה פגישה',meeting_held:'התקיימה פגישה',meeting_cancelled:'פגישה בוטלה',meeting_pending:'בירור פגישה'};
const actions={note:'הערה בלבד',spoken:'דיברתי',no_answer:'לא ענה',awaiting:'ממתין לתשובה',meeting_set:'נקבעה פגישה',meeting_held:'התקיימה פגישה',not_interested:'לא מעוניין',remind:'תזכורת להתקשרות',defer:'דחיית מעקב',archive:'העבר לארכיון',restore:'החזר מהארכיון',agreement_pause:'השהה מעקב הסכם',agreement_stop:'הפסק מעקב הסכם',agreement_resume:'חדש מעקב הסכם',hide_view:'הסר מהמעקב בלבד',show_view:'החזר למעקב'};
const dueActions=new Set(['remind','defer','agreement_pause']);
function interpret(s,agreement){
 const t=String(s).trim().replace(/[״"]/g,'');let a='note',b=null,days=null;
 if(!t||/[?？]|האם|אולי|אם יהיה|לא להעביר|לא להפסיק|לא להכניס|אמר לי|הוא אמר/.test(t))return {a,b,days};
 let m=t.match(/(?:בעוד|עוד|להמתין|לחכות|לדחות)\s*(\d{1,3})\s*(יום|ימים|שבועות|שבוע)/);
 if(m)days=Number(m[1])*(m[2].includes('שבוע')?7:1);else for(const [word,n] of [['שבועיים',14],['יומיים',2],['שלושה ימים',3],['ארבעה ימים',4],['שבוע',7],['חודש',30],['יום',1]])if(new RegExp('(?:בעוד|עוד|להמתין|לחכות|לדחות)\\s*'+word+'(?:\\s|$|[.,])').test(t)){days=n;break}
 if(/מחר/.test(t))days=1;if(days!==null&&(days<0||days>366))days=null;
 if(agreement&&/^(?:להפסיק|הפסק|תפסיק|לא לשלוח יותר|אין צורך לשלוח)/.test(t))a='agreement_stop';
 else if(agreement&&/^(?:לחדש|חדש|החזר למעקב)/.test(t))a='agreement_resume';
 else if(agreement&&/^(?:להשהות|השהה|תשהה)/.test(t))a='agreement_pause';
 else if(/^(?:להעביר|העבר|תעביר|להכניס|הכנס|תכניס)\s+(?:אותו\s+)?(?:לארכיון|בארכיון)/.test(t))a='archive';
 else if(/^(?:תזכיר|תזכורת|תן לי תזכורת|להתקשר|לחזור אליו|לחזור אליה)/.test(t))a='remind';
 else if(/^(?:להמתין|לחכות|לדחות|המתן)/.test(t))a=agreement?'agreement_pause':'defer';
 else if(/^(?:לא ענה|לא ענתה|אין מענה)/.test(t))a='no_answer';
 else if(/^(?:דיברתי|שוחחתי|דיברנו|שוחחנו)/.test(t)&&!/(?:לא דיברתי|לא שוחחתי)/.test(t))a='spoken';
 else if(/^(?:ממתין|ממתינה|מחכה)/.test(t))a='awaiting';
 else if(/^(?:נקבעה פגישה|קבעתי פגישה|תואמה פגישה)/.test(t))a='meeting_set';
 else if(/^(?:התקיימה פגישה|נפגשתי)/.test(t))a='meeting_held';
 else if(/^(?:לא מעוניין|לא מעוניינת|הלקוח לא מעוניין|הלקוחה לא מעוניינת)/.test(t))a='not_interested';
 if(['spoken','no_answer','awaiting','meeting_set','meeting_held'].includes(a)&&/(?:[,.;]\s*|ו)(?:תזכיר לי|תן לי תזכורת|תזכורת)/.test(t))b='remind';
 return {a,b,days}
}
function normPhone(s,country){
 const local=localPhone(s,country);if(local)return '972'+local.slice(1);
 const raw=String(s||'').trim();if(!/^[+\d\s().\-\u200e\u200f]+$/.test(raw))return '';
 let n=raw.replace(/\D/g,'');if(n.startsWith('00'))n=n.slice(2);
 if(n.startsWith('972')||n.startsWith('0'))return '';
 return /^[1-9]\d{7,14}$/.test(n)?n:'';
}
function localPhone(s,country){
 const raw=String(s||'').trim();if(!/^[+\d\s().\-\u200e\u200f]+$/.test(raw))return '';
 let d=raw.replace(/\D/g,'');if(/^(?:00972|972)/.test(d))d='0'+d.replace(/^(?:00972|972)0?/,'');
 else if((country&&country!=='IL')||raw.startsWith('+')||d.startsWith('00'))return '';
 return /^(?:0[23489]\d{7}|0[57]\d{8})$/.test(d)?d:'';
}
function displayPhone(s,country){const d=localPhone(s,country);return d?d.slice(0,d.length===10?3:2)+'-'+d.slice(d.length===10?3:2):String(s||'').trim()}
function phoneInTitle(s){return [...new Set((String(s).match(/(?:\+?972[\s-]?|0)(?:\d[\s-]?){8,9}/g)||[]).map(v=>normPhone(v)).filter(Boolean))]}
function recipientFirstName(r){if(!r)return '';let raw=String(r.table==='businesses'?(r.owner_name||''):(r.first_name||r.full_name||'')).trim().replace(/^(?:מר|גב׳|גברת|ד״ר|ד"ר|פרופ׳|Mr\.?|Mrs\.?|Ms\.?|Dr\.?)\s+/iu,'');if(!raw||/^(?:ללא שם|לא ידוע|לא נמסר|unknown|no name|n\/a)(?:\s|$)/iu.test(raw))return '';let first=raw.split(/\s+/)[0].replace(/^[^\p{L}]+|[^\p{L}\p{M}]+$/gu,'');return /^[\p{L}\p{M}'’׳״-]+$/u.test(first)?first:''}
function lead(x){return {...x,table:'leads',side:x.type==='seller'||x.lead_side==='seller'?'seller':'buyer',name:x.full_name||'ללא שם',subject:x.business_name||x.requested_field||x.intake_customer_wants||x.lead_business_label||'',summary:x.intake_conversation_summary||x.notes||'',number:x.client_number}}
function business(x){return {...x,table:'businesses',side:'seller',name:x.owner_name||x.internal_name||'ללא שם',subject:x.internal_name||'',summary:x.notes||'',phone:x.owner_phone,phone2:x.contact2_phone,number:x.business_number}}
function broker(x){return {...x,table:'brokers',side:'broker',name:x.full_name||'ללא שם',subject:x.office_name||'מתווך',summary:x.notes||x.short_note||''}}
function latest(values){return values.filter(Boolean).sort().at(-1)||null}
function members(r){return r.members||[r]}
function displayBusinessName(r){const value=r.table==='businesses'?r.internal_name:r.table==='brokers'?r.office_name:r.business_name;return String(value||'').trim()===String(r.name||'').trim()?'':String(value||'').trim()}
function recordSignature(r,events,controls){
 return V.signature(members(r).slice().sort((a,b)=>key(a).localeCompare(key(b))).map(m=>{const e=events.get(key(m))||{},c=controls.get(key(m))||{};return [key(m),m.status,m.agreement_status,m.agreement_signed,m.agreement_email_sent_at,m.lead_call_status,m.handling_status,m.last_call_at,m.next_call_due,m.is_archived,m.archived_at,m.updated_at,e.agreement_status,e.signed,e.sent_at,e.signed_at,c.followup_status,c.agreement_mode,c.agreement_until,c.review_after,c.updated_at].map(v=>v??null)}))
}
function taskSignature(t){return V.signature([t.status,t.due_date,t.due_time,t.updated_at])}
function meetingSignature(e){return V.signature([e.start_at,e.end_at,e.title,e.location])}
function effectiveSigned(r,events){const signed=signedDate(r,events),sent=sentDate(r,events);return r.agreement_status===SIGNED||r.agreement_signed===true||!!signed&&(!sent||signed>=sent)}
function olderPending(r,events,range){const d=sentDate(r,events);return isPending(r)&&!effectiveSigned(r,events)&&!!d&&dateKey(d)<range.from}

function sentDate(r,events){return latest(members(r).flatMap(m=>[events.get(key(m))?.sent_at,m.agreement_email_sent_at]))}
function signedDate(r,events){return latest(members(r).map(m=>events.get(key(m))?.signed_at))}
function personName(s){return String(s||'').normalize('NFKC').replace(/\s*\([^)]*\)\s*$/,'').replace(/\s+/g,' ').trim().toLowerCase()}
function canonicalRows(rows){
 const parents=rows.map((_,i)=>i),find=i=>parents[i]===i?i:(parents[i]=find(parents[i])),join=(a,b)=>{a=find(a);b=find(b);if(a!==b)parents[b]=a};
 const leadIds=new Map(),identity=new Map();
 rows.forEach((r,i)=>{if(r.table==='leads')leadIds.set(r.id,i)});
 rows.forEach((r,i)=>{
  if(r.table==='businesses'){let l=leadIds.get(r.id)??leadIds.get(r.seller_id);if(l!==undefined)join(i,l)}
  const p=localPhone(r.phone,r.country_code)||normPhone(r.phone,r.country_code),n=personName(r.name);
  if(p&&n&&n!=='ללא שם'){let k=r.side+'|'+p+'|'+n;if(identity.has(k))join(i,identity.get(k));else identity.set(k,i)}
 });
 const groups=new Map();rows.forEach((r,i)=>{let g=find(i);if(!groups.has(g))groups.set(g,[]);groups.get(g).push(r)});
 const rank=r=>[!r.is_archived?1:0,r.table==='businesses'?2:r.table==='leads'?1:0,r.agreement_status===SIGNED?2:r.agreement_status===ACTIVE?1:0];
 const compare=(a,b)=>{let aa=rank(a),bb=rank(b);for(let i=0;i<aa.length;i++)if(aa[i]!==bb[i])return bb[i]-aa[i];return String(b.created_at||'').localeCompare(String(a.created_at||''))||key(a).localeCompare(key(b))};
 return [...groups.values()].map(g=>{
  let ordered=g.slice().sort(compare),primary=ordered[0],leadRows=g.filter(r=>r.table==='leads'),lastLead=leadRows.slice().sort((a,b)=>String(b.last_call_at||'').localeCompare(String(a.last_call_at||'')))[0];
  let name=primary.name;if(primary.table==='businesses'&&lastLead&&personName(name)===personName(lastLead.name))name=name.replace(/\s*\([^)]*\)\s*$/,'');
  return {...primary,name,phone:primary.phone||ordered.find(m=>m.phone)?.phone,members:ordered,leadCreatedAt:latest(leadRows.map(m=>m.created_at)),last_call_at:latest(g.map(m=>m.last_call_at)),lead_call_status:primary.lead_call_status||lastLead?.lead_call_status,summary:primary.summary||ordered.find(m=>m.summary)?.summary||''};
 });
}
function isPending(r){return !r.is_archived&&r.agreement_status===ACTIVE&&!r.agreement_signed}
function href(r){return r.table==='businesses'?'businesses.html?open='+encodeURIComponent(r.id):r.table==='brokers'?'brokers.html?open='+encodeURIComponent(r.id):'leads-hub.html?open='+encodeURIComponent(r.id)}

/* Tasks and card history use typed record IDs, never a name guessed from the task title. */
function taskRecord(task,rows,operations=[]){
 const types={lead:'leads',buyer:'leads',leads:'leads',business:'businesses',businesses:'businesses',broker:'brokers',brokers:'brokers'};
 let table,id;
 if(task.related_type||task.related_id){
  table=types[task.related_type];id=task.related_id;
 }else{
  const op=operations.find(o=>o.task_id===task.id);
  if(op){table=types[op.record_table];id=op.record_id}
  else if(task.buyer_id&&!task.business_id){table='leads';id=task.buyer_id}
  else if(task.business_id&&!task.buyer_id){table='businesses';id=task.business_id}
 }
 if(!table||!id)return null;
 for(const group of rows){
  const target=members(group).find(m=>m.table===table&&m.id===id);
  if(target)return {...target,members:members(group)};
 }
 return null;
}
const historyFields={
 leads:{select:'id,full_name,notes,intake_conversation_summary,intake_conversation_notes,intake_customer_wants,intake_important_details,meeting_summary,updated_at,last_call_at,lead_call_status,handling_status',fields:[['intake_conversation_summary','מהות השיחה'],['intake_conversation_notes','חקר שוק ראשוני'],['notes','הערות בכרטיס'],['intake_customer_wants','מה הלקוח מבקש'],['intake_important_details','פרטים חשובים'],['meeting_summary','סיכום פגישה']]},
 businesses:{select:'id,owner_name,internal_name,seller_id,notes,updated_at',fields:[['notes','הערות בכרטיס העסק']]},
 brokers:{select:'id,full_name,notes,short_note,updated_at',fields:[['notes','הערות בכרטיס'],['short_note','הערה קצרה']]}
};
function recordLabel(table,card){return (table==='businesses'?'עסק: '+(card.internal_name||card.owner_name||''):table==='brokers'?'מתווך: '+(card.full_name||''):'ליד / קונה: '+(card.full_name||''))}
function historyEntries(table,card,notes=[],calls=[],meetings=[]){
 const source=recordLabel(table,card),fields=[],events=[];
 for(const [k,label] of historyFields[table].fields){const text=String(card[k]||'').trim();if(text)fields.push({label,source,text})}
 for(const n of notes){if(String(n.note_text||'').trim())events.push({id:'note:'+n.id,label:'הערה',source,at:n.created_at,text:n.note_text})}
 for(const n of calls){const text=[n.ai_gist,n.ai_body,n.transcript].filter(Boolean).join('\n\n')||(n.answered===false?'שיחה ללא מענה':n.answered===true?'שיחה ללא סיכום מתועד':'');if(text)events.push({id:'call:'+n.id,label:'שיחת טלפון',source,at:n.started_at,text})}
 for(const n of meetings){const text=[n.summary_text,n.decisions,n.notes,n.raw_transcript].filter(Boolean).join('\n\n');if(text)events.push({id:'meeting:'+n.id,label:'פגישה',source,at:n.meeting_date,text})}
 return {fields,events};
}
async function readCardHistory(r,client=db){
 const errors=[],cards=[],fields=[],events=[],seen=new Set();
 const read=(table,columns,transform)=>pages(table,columns,transform,client);
 async function safe(label,fn){try{return await fn()}catch(e){errors.push(label+': '+e.message);return []}}
 async function card(table,id){
  const spec=historyFields[table];if(!spec)throw Error('סוג כרטיס אינו נתמך');
  const {data,error}=await client.from(table).select(spec.select).eq('id',id).maybeSingle();
  if(error)throw Error(error.message);if(!data)throw Error('הכרטיס לא נמצא');
  return data;
 }
 // The selected record is re-read from the database on every opening/refresh.
 const main=await card(r.table,r.id);cards.push({table:r.table,card:main});
 if(r.table==='businesses'){
  const seller=main.seller_id||members(r).find(m=>m.table==='leads'&&m.id===r.id)?.id;
  if(seller){const linked=await safe('ליד מקושר',async()=>[await card('leads',seller)]);linked.forEach(c=>cards.push({table:'leads',card:c}))}
 }else if(r.table==='leads'){
  const linked=await safe('עסקים מקושרים',()=>read('businesses',historyFields.businesses.select,q=>q.eq('seller_id',r.id).eq('is_test',false).order('id')));
  linked.forEach(c=>cards.push({table:'businesses',card:c}));
  const exact=members(r).find(m=>m.table==='businesses'&&m.id===r.id);
  if(exact&&!linked.some(c=>c.id===exact.id)){
   const same=await safe('עסק מקושר',async()=>[await card('businesses',exact.id)]);
   same.forEach(c=>cards.push({table:'businesses',card:c}));
  }
 }
 await Promise.all(cards.map(async({table,card:c})=>{
  const [notes,calls,extraCalls,meetings]=await Promise.all([
   safe('הערות '+recordLabel(table,c),()=>read('record_notes','id,note_text,created_at',q=>q.eq('table_name',table).eq('record_id',c.id).order('created_at',{ascending:false}).order('id'))),
   table==='leads'?safe('שיחות',()=>read('phone_calls','id,started_at,ai_gist,ai_body,transcript,answered',q=>q.eq('lead_id',c.id).eq('is_test',false).eq('is_hidden',false).order('started_at',{ascending:false}).order('id'))):[],
   table==='leads'?safe('שיחות מקושרות',()=>read('phone_calls','id,started_at,ai_gist,ai_body,transcript,answered',q=>q.contains('existing_lead_ids',[c.id]).eq('is_test',false).eq('is_hidden',false).order('started_at',{ascending:false}).order('id'))):[],
   table!=='brokers'?safe('פגישות',()=>read('match_meetings','id,meeting_date,summary_text,decisions,notes,raw_transcript',q=>q.eq(table==='leads'?'buyer_id':'business_id',c.id).is('deleted_at',null).order('meeting_date',{ascending:false}).order('id'))):[]
  ]);
  const h=historyEntries(table,c,notes,[...calls,...extraCalls],meetings);fields.push(...h.fields);for(const e of h.events)if(!seen.has(e.id)){seen.add(e.id);events.push(e)}
 }));
 events.sort((a,b)=>String(b.at||'').localeCompare(String(a.at||''))||String(a.id).localeCompare(String(b.id)));
 return {fields,events,errors,main};
}
function historyHtml(h){
 const format=v=>v?nice(v)+(String(v).includes('T')||String(v).includes(' ')?' '+hh(v):''):'ללא תאריך';
 const item=(x,dated=false)=>'<article class="card-history-item"><strong>'+esc(x.label)+'</strong><small>'+esc(x.source)+(dated?' · '+esc(format(x.at)):'')+'</small><div>'+esc(x.text)+'</div></article>';
 const warning=h.errors.length?'<p class="error" role="alert">טעינה חלקית: '+esc(h.errors.join(' | '))+'</p>':'';
 const mainStatus=h.main?.lead_call_status?'<p class="muted">מצב שיחה נוכחי: '+esc(statuses[h.main.lead_call_status]||h.main.lead_call_status)+(h.main.last_call_at?' · '+esc(format(h.main.last_call_at)):'')+'</p>':'';
 return warning+mainStatus+(h.events.length?'<h4>התיעוד האחרון</h4>'+item(h.events[0],true):'')+(h.fields.length?'<h4>מידע עדכני בכרטיס</h4>'+h.fields.map(x=>item(x)).join(''):'')+(h.events.length>1?'<h4>היסטוריית שיחות, הערות ופגישות</h4>'+h.events.slice(1).map(x=>item(x,true)).join(''):'')+(!h.fields.length&&!h.events.length&&!h.errors.length?'<p class="muted">לא נמצא תיעוד בכרטיס ובשיחות המקושרות.</p>':'');
}
function attachHistory(r){
 const panel=$('historyContent'),status=$('historyStatus'),button=$('historyReload');
 let busy=false,stopped=false;
 const refresh=async()=>{
  if(stopped||busy||activeDialog||!panel.isConnected)return;
  busy=true;button.disabled=true;status.textContent='קורא מכרטיס הלקוח…';
  try{const h=await readCardHistory(r);if(stopped||!panel.isConnected)return;const html=historyHtml(h);if(panel.innerHTML!==html)panel.innerHTML=html;
   status.textContent=h.errors.length?'חלק מהמקורות לא נטענו · אפשר לרענן':'נבדק מול הכרטיס '+hh(new Date());
  }catch(e){if(!stopped&&panel.isConnected){status.textContent='לא ניתן לאמת את ההיסטוריה: '+e.message;panel.replaceChildren();}}
  finally{busy=false;if(!stopped&&panel.isConnected)button.disabled=false}
 };
 button.onclick=()=>void refresh();void refresh();
 const stop=root.BSDReportingLive.start(db,'followup-card',refresh,{ready:()=>!activeDialog&&!busy&&panel.isConnected});
 $('pop').addEventListener('close',()=>{stopped=true;stop()},{once:true});
}

const T=[['weekly','דוח שבועי'],['newleads','לידים'],['buyers','מעקבי קונים'],['sellers','מוכרים'],['agreements','הסכמים לא חתומים'],['signed','הסכמים חתומים'],['brokers','מתווכים'],['tasks','תזכורות'],['meetings','פגישות היום'],['paused','מושהים'],['archive','ארכיון']];
let db,profile,visibility,visibilitySaving=false,hiddenExpanded=false,range=rangeFor(7),mode='7',tab=root.location?.hash==='#buyers'?'buyers':'weekly',loading=false,activeDialog=false,state={rows:[],ev:new Map(),ctrl:new Map(),notes:new Map(),calls:new Map(),tasks:[],ops:[],cal:[],sync:null};let loaded=false;
let reviewCatalog=new Map(),allBuyers=false,transferred=new Map(),transferError=false,matchIndex=new Map();
const matchedFor=r=>members(r).filter(m=>m.table==='leads'&&m.side==='buyer').flatMap(m=>matchIndex.get(m.id)||[]);
const buyerSearch=()=>tab==='buyers'&&!!$('search').value.trim();
const sentFor=r=>members(r).flatMap(m=>transferred.get(m.id)||[]);
const currentSignature=r=>recordSignature(r,state.ev,state.ctrl);
const isHidden=r=>visibility?.hidden(key(r),currentSignature(r));
const taskKey=t=>'tasks:'+t.id,meetingKey=e=>'meetings:'+e.event_id;
const taskHidden=t=>visibility?.hidden(taskKey(t),taskSignature(t));
const meetingHidden=e=>visibility?.hidden(meetingKey(e),meetingSignature(e));
const control=r=>members(r).map(m=>state.ctrl.get(key(m))).filter(Boolean).sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)))[0]||{};
const note=r=>members(r).map(m=>state.notes.get(key(m))).filter(Boolean).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))[0];
const callAt=r=>latest(members(r).map(m=>state.calls.get(m.id)));
const paused=r=>{const c=control(r);return c.agreement_mode==='stopped'||(c.agreement_mode==='paused'&&c.agreement_until>dateKey())};
const deferred=r=>{const d=control(r).review_after;return !!d&&d>dateKey()};
const active=r=>!r.is_archived&&!deferred(r);
const agrees=r=>isPending(r)&&!effectiveSigned(r,state.ev)&&!paused(r)&&!deferred(r)&&within(sentDate(r,state.ev),range);
const missing=r=>isPending(r)&&!effectiveSigned(r,state.ev)&&!paused(r)&&!deferred(r)&&!sentDate(r,state.ev);
const activity=r=>[r.created_at,r.last_call_at,note(r)?.created_at,callAt(r),sentDate(r,state.ev)].some(v=>within(v,range));
const contact=r=>within(r.last_call_at,range)||within(callAt(r),range);
const sort=(l,date)=>l.slice().sort((a,b)=>String(date(b)||'').localeCompare(String(date(a)||'')));
const recentDate=r=>[r.created_at,r.last_call_at,note(r)?.created_at,callAt(r),sentDate(r,state.ev)].filter(Boolean).sort().at(-1);
function sets(){let R=state.rows.filter(r=>!isHidden(r)),today=dateKey(),work=actionableTasks(state.tasks,taskHidden,t=>taskRecord(t,state.rows,state.ops),control,today,range);return {
 dueCalls:dueCallRows(R,control,today),dueTasks:work.due,
 agreements:sort(R.filter(agrees),r=>sentDate(r,state.ev)),olderAgreements:sort(R.filter(r=>!paused(r)&&!deferred(r)&&olderPending(r,state.ev,range)),r=>sentDate(r,state.ev)),unknown:R.filter(missing),signed:sort(R.filter(r=>!r.is_archived&&effectiveSigned(r,state.ev)&&within(signedDate(r,state.ev),range)),r=>signedDate(r,state.ev)),signedUnknown:R.filter(r=>!r.is_archived&&effectiveSigned(r,state.ev)&&!signedDate(r,state.ev)),
 buyers:sort(R.filter(r=>active(r)&&r.side==='buyer'&&
 (allBuyers||buyerSearch()||activity(r)||sentFor(r).some(t=>within(t.sent_at,range))||matchedFor(r).some(t=>within(t.updated_at,range)))),
 r=>latest([recentDate(r),...sentFor(r).map(t=>t.sent_at),...matchedFor(r).map(t=>t.updated_at)])),
 sellers:sort(R.filter(r=>active(r)&&r.side==='seller'&&activity(r)),recentDate),
 brokers:sort(R.filter(r=>active(r)&&r.side==='broker'&&activity(r)),recentDate),
 newleads:sort(R.filter(r=>!r.is_archived&&within(r.leadCreatedAt,range)),r=>r.leadCreatedAt),
 sellerNoAgreement:sort(R.filter(r=>active(r)&&r.side==='seller'&&r.agreement_status==='אין הסכם'&&activity(r)),recentDate),
 called:sort(R.filter(r=>active(r)&&r.side==='buyer'&&contact(r)),recentDate),
 archive:sort(R.filter(r=>r.is_archived&&within(r.archived_at,range)),r=>r.archived_at),
 paused:sort(R.filter(r=>!r.is_archived&&(paused(r)||deferred(r))&&within(control(r).updated_at,range)),r=>control(r).updated_at),
 tasks:work.history,future:work.future,
 meetings:state.cal.filter(e=>!meetingHidden(e)&&dateKey(e.start_at)===dateKey())}}
async function pages(table,columns,transform=q=>q,client=db){let rows=[];for(let i=0;i<50;i++){let q=transform(client.from(table).select(columns)).range(i*500,i*500+499);let {data,error}=await q;if(error)throw Error(table+': '+error.message);if(!Array.isArray(data))throw Error('תשובה לא תקינה: '+table);rows.push(...data);if(data.length<500)return rows;}throw Error('התקבלה רשימה חלקית: '+table)}
async function load(){if(loading||visibilitySaving)return;loading=true;loaded=false;if(tab==='buyers'){$('list').replaceChildren();$('list').textContent='בודק התאמות ועסקים לכל הקונים…'}$('reload').disabled=true;$('error').textContent='';$('dateLabel').textContent='טוען רשימות…';try{
range=rollingRange(mode,range,dateKey());$('from').value=range.from;$('to').value=range.to;
const lo=shift(range.from,-1)+'T00:00:00Z',hi=shift(range.to,2)+'T00:00:00Z';
let [L,B,K,E,C,N,P,Q,O,M,S,,transfers,matchRows]=await Promise.all([
pages('leads','id,first_name,full_name,phone,phone2,client_number,type,lead_side,lead_call_status,handling_status,business_name,requested_field,intake_customer_wants,lead_business_label,intake_conversation_summary,notes,agreement_status,agreement_signed,agreement_email_sent_at,created_at,last_call_at,next_call_due,is_archived,archived_at,archive_reason,is_test,owner_language,country_code,status,updated_at',q=>q.eq('is_test',false).order('id')),
pages('businesses','id,owner_name,owner_phone,contact2_phone,business_number,internal_name,anon_display_name,notes,agreement_status,agreement_email_sent_at,created_at,is_archived,archived_at,archive_reason,is_test,owner_language,seller_id,country_code,status,updated_at',q=>q.eq('is_test',false).order('id')),
pages('brokers','id,first_name,full_name,phone,office_name,notes,short_note,agreement_status,agreement_email_sent_at,created_at,is_archived,archived_at,archive_reason,owner_language,status,updated_at',q=>q.order('id')),
pages('rpt_agreements','id,entity,sent_at,signed_at,agreement_status,signed',q=>q.order('entity').order('id')),
pages('bsd_followup_control','*',q=>q.eq('owner_id',profile.id).order('record_id')),
pages('record_notes','id,record_id,table_name,note_text,created_at',q=>q.in('table_name',['leads','businesses','brokers']).gte('created_at',lo).lt('created_at',hi).order('created_at',{ascending:false}).order('id')),
pages('phone_calls','id,lead_id,started_at',q=>q.eq('is_test',false).eq('is_hidden',false).eq('answered',true).not('lead_id','is',null).gte('started_at',lo).lt('started_at',hi).order('started_at',{ascending:false}).order('id')),
pages('tasks','id,title,description,due_date,due_time,status,related_type,related_id,buyer_id,business_id,updated_at',q=>q.eq('assigned_to',profile.id).eq('status','פתוחה').order('due_date').order('id')),
pages('bsd_followup_operations','id,record_table,record_id,calendar_state,calendar_event_id,task_id',q=>q.eq('owner_id',profile.id).not('task_id','is',null).order('id')),
pages('bsd_followup_calendar','*',q=>q.eq('owner_id',profile.id).order('start_at').order('event_id')),
pages('bsd_followup_calendar_sync','*',q=>q.eq('owner_id',profile.id)),visibility.load(),root.BSDBuyerReview.transfers().catch(()=>null),
root.BSDBuyerReview.readMatches().catch(()=>null)]);
reviewCatalog=new Map(B.map(b=>[b.id,b]));
matchIndex=new Map();
transferred=new Map();transferError=!transfers||!matchRows;
if(!transferError){
 try{matchIndex=root.BSDBuyerReview.indexMatches(matchRows,B)}
 catch{transferError=true}
}
for(const t of transfers||[]){if(!transferred.has(t.buyer_id))transferred.set(t.buyer_id,[]);transferred.get(t.buyer_id).push(t)}
let ns=new Map(),cs=new Map();for(const n of N){let k=n.table_name+':'+n.record_id;if(within(n.created_at,range)&&!ns.has(k))ns.set(k,n)}for(const c of P){if(within(c.started_at,range)&&!cs.has(c.lead_id))cs.set(c.lead_id,c.started_at)}
state={rows:canonicalRows([...L.map(lead),...B.map(business),...K.map(broker)]),ev:new Map(E.map(e=>[e.entity+':'+e.id,e])),ctrl:new Map(C.map(c=>[c.record_table+':'+c.record_id,c])),notes:ns,calls:cs,tasks:Q,ops:O,cal:M,sync:S[0]||null};
await visibility.reconcile([...state.rows.map(r=>[key(r),currentSignature(r)]),...state.tasks.map(t=>[taskKey(t),taskSignature(t)]),...state.cal.map(e=>[meetingKey(e),meetingSignature(e)])],['leads:','businesses:','brokers:','tasks:','meetings:']);
loaded=true;render();void root.BSDFollowupInvoices?.refresh();$('dateLabel').textContent='טווח הדוח: '+nice(range.from)+' עד '+nice(range.to)+' · עודכן '+hh(new Date());
}catch(e){loaded=false;$('list').replaceChildren();$('summary').replaceChildren();$('error').textContent='הנתונים לא נטענו במלואם. '+e.message;$('dateLabel').textContent='לא אומתה טעינת הדוח';}finally{loading=false;$('reload').disabled=false}}
function search(r){const s=$('search').value.trim().toLowerCase();return !s||[r.name,r.subject,r.phone,displayPhone(r.phone,r.country_code),r.number,r.summary,note(r)?.note_text,...(tab==='buyers'?[...matchedFor(r).flatMap(m=>[m.business_name,m.business_number]),...sentFor(r).map(t=>reviewCatalog.get(t.business_id)?.internal_name)]:[]),...members(r).flatMap(m=>[m.name,m.subject,m.phone,displayPhone(m.phone,m.country_code),m.number])].some(v=>String(v||'').toLowerCase().includes(s))}
function stat(r){let c=control(r);if(r.is_archived)return 'בארכיון';if(paused(r))return c.agreement_mode==='stopped'?'מעקב הסכם הופסק':'מושהה עד '+nice(c.agreement_until);if(deferred(r))return 'נדחה עד '+nice(c.review_after);return (r.table==='businesses'?c.followup_status:null)||statuses[r.lead_call_status]||c.followup_status||'טרם תועד טיפול'}
function selectTab(id){
 if(loading||visibilitySaving)return;
 tab=id;
 if(id==='buyers'){void load();return}
 render();
}
function render(){if(!loaded)return;let d=sets();$('tabs').innerHTML=T.map(([id,label])=>'<button role="tab" aria-selected="'+(id===tab)+'" data-tab="'+id+'">'+label+(id==='buyers'&&transferError?'':d[id]?' <span class="count">'+((id==='meetings'&&calendarStale(state.sync)?'לא אומת':d[id].length+(id==='agreements'?d.olderAgreements.length+d.unknown.length:id==='tasks'?d.dueTasks.length:0)))+'</span>':'')+'</button>').join('');$('tabs').querySelectorAll('button').forEach(b=>b.onclick=()=>selectTab(b.dataset.tab));
$('summary').innerHTML=[['לידים בטווח','newleads',d.newleads.length],['ממתינים לחתימה בטווח','agreements',d.agreements.length],['נחתמו בטווח','signed',d.signed.length],['מעקבי קונים','buyers',transferError?'לא אומת':d.buyers.length],['שיחות לתזכורת/בדיקה','weekly',d.dueCalls.length],['משימות באיחור או היום','tasks',d.dueTasks.length],['פגישות היום','meetings',calendarStale(state.sync)?'לא אומת':d.meetings.length]].map(([label,id,count])=>'<button data-id="'+id+'">'+label+' <b>'+count+'</b></button>').join('');$('summary').querySelectorAll('button').forEach(b=>b.onclick=()=>selectTab(b.dataset.id));
$('list').replaceChildren();
if(!loaded)return;
let block=(title,rows,kind='activity',detail='')=>table(title,rows.filter(search),kind,detail);
if(tab==='weekly'){
 block('שיחות שמועדן הגיע או עבר',d.dueCalls,'due','ללא תלות בטווח ההיסטוריה. בדקו תיעוד וסטטוס לפני חיוג; מועד ישן אינו הוכחה שלא טופל.');
 tasks('משימות פתוחות שמועדן הגיע או עבר',d.dueTasks);
 root.BSDFollowupInvoices?.render($('list'),$('search').value);
 const seen=new Set(),once=(title,rows,kind='activity',detail='')=>{let list=rows.filter(r=>!seen.has(key(r)));list.forEach(r=>seen.add(key(r)));block(title,list,kind,detail)};
 once('מוכרים שנשלח להם הסכם ולא חתמו',d.agreements.filter(r=>r.side==='seller'),'agreement','תאריך השליחה מתוך יומן הפעילות');
 once('קונים שנשלח להם הסכם ולא חתמו',d.agreements.filter(r=>r.side==='buyer'),'agreement');
 once('מתווכים שנשלח להם הסכם ולא חתמו',d.agreements.filter(r=>r.side==='broker'),'agreement');
 if(d.unknown.length)once('הסכמים שנשלחו ללא תאריך מתועד',d.unknown,'agreement','תאריך השליחה טרם אומת');
 once('הסכמים שנחתמו בטווח',d.signed,'signed');
 if(d.signedUnknown.length)once('הסכמים חתומים ללא תאריך מתועד',d.signedUnknown,'signed');
 once('הסכמים שנשלחו בעבר ולא חתמו',d.olderAgreements,'agreement','הסכמים שנשלחו לפני הטווח שנבחר ועדיין ממתינים לחתימה');
 once('בעלי עסקים בלי הסכם',d.sellerNoAgreement);
 once('קונים שנוצר איתם קשר',d.called,'call');
 once('לידים נוספים שנקלטו בטווח',d.newleads,'created','כל הלידים בטווח זמינים גם בלשונית לידים');
}else if(tab==='newleads'){
 block('כל הלידים שנקלטו בטווח',d.newleads,'created');
}else if(tab==='agreements'){
 block('מוכרים ממתינים לחתימה',d.agreements.filter(r=>r.side==='seller'),'agreement');
 block('קונים ממתינים לחתימה',d.agreements.filter(r=>r.side==='buyer'),'agreement');
 block('מתווכים ממתינים לחתימה',d.agreements.filter(r=>r.side==='broker'),'agreement');
 block('הסכמים שנשלחו בעבר ולא חתמו',d.olderAgreements,'agreement');
 if(d.unknown.length)block('הסכמים ללא תאריך שליחה מאומת',d.unknown,'agreement','לא נכללים בספירת הטווח. נדרש אימות תאריך לפני שיוך לשבוע.');
}else if(tab==='signed'){block('הסכמים שנחתמו בטווח',d.signed,'signed');if(d.signedUnknown.length)block('חתומים ללא תאריך חתימה מתועד',d.signedUnknown,'signed','אינם נכללים בספירת הטווח');
}else if(tab==='tasks'){tasks('משימות פתוחות שמועדן הגיע או עבר',d.dueTasks);tasks('משימות עתידיות בתקופה שנבחרה',d.tasks);if(d.future.length)tasks('תזכורות עתידיות השבוע',d.future)}
else if(tab==='meetings'){meetings(d.meetings)}
else if(tab==='paused'){block('מעקבים מושהים או שהופסקו בתקופה',d.paused,'paused');let older=state.rows.filter(r=>!isHidden(r)&&!r.is_archived&&(paused(r)||deferred(r))&&!within(control(r).updated_at,range));if(older.length)block('מעקבים מושהים מתקופות קודמות',older,'paused','מוצגים בנפרד כדי שתוכל לחדש מעקב גם לאחר שעבר השבוע')}
else if(tab==='buyers'){
 if(transferError){
   const warning=document.createElement('section');warning.className='panel empty';warning.setAttribute('role','alert');
   warning.textContent='בדיקת ההתאמות והשליחות לא הושלמה. ';
   const retry=document.createElement('button');retry.type='button';retry.textContent='בדוק שוב';retry.onclick=load;
   warning.append(retry);$('list').append(warning);return;
 }
 const toggle=document.createElement('button');toggle.type='button';toggle.style.cssText='margin-bottom:12px;white-space:normal;max-width:100%';
 toggle.textContent=allBuyers?'חזרה לטווח הדוח':'כל הקונים וההתאמות בכל התקופות';
 toggle.onclick=()=>{allBuyers=!allBuyers;render()};$('list').append(toggle);
 block(allBuyers||buyerSearch()?'מעקבי קונים בכל התקופות':'מעקבי קונים בטווח הדוח',d.buyers,'buyer',
 'סמן ליד הקונה את העסקים ששלחת לו. ההודעה תופיע מתחת לבחירה. לחיצה על שם הקונה תציג גם סיכומי שיחות והעברות נוספות.');
}
else block(({sellers:'מוכרים',brokers:'מתווכים',archive:'כרטיסים שהועברו לארכיון'})[tab],d[tab]||[],tab==='archive'?'archive':'activity');
 renderHidden();
}
function table(title,rows,kind,detail){
let box=document.createElement('section');box.className='panel';box.innerHTML='<h2>'+esc(title)+'<span class="count">'+rows.length+'</span></h2>'+(detail?'<p class="explain">'+esc(detail)+'</p>':'');if(!rows.length){box.innerHTML+='<div class="empty">אין רשומות בטווח שנבחר</div>';$('list').append(box);return}
const dates={due:'מועד לחזרה',buyer:'תאריך שליחה רשום',signed:'תאריך חתימה',agreement:'תאריך שליחה',call:'שיחה אחרונה',created:'תאריך קליטה',archive:'תאריך ארכיון',paused:'עדכון מעקב',activity:'פעילות בטווח'};
const getDate=r=>kind==='due'?r.dueTarget?.next_call_due:kind==='buyer'?latest(sentFor(r).map(t=>t.sent_at)):kind==='signed'?signedDate(r,state.ev):kind==='agreement'?sentDate(r,state.ev):kind==='archive'?r.archived_at:kind==='paused'?control(r).updated_at:kind==='created'?r.leadCreatedAt:kind==='call'?([r.last_call_at,callAt(r)].filter(v=>within(v,range)).sort().at(-1)):([r.created_at,r.last_call_at,note(r)?.created_at,callAt(r),sentDate(r,state.ev)].filter(v=>within(v,range)).sort().at(-1));
const cell=(label,content)=>'<td data-label="'+esc(label)+'">'+content+'</td>';
let body=rows.map((r,i)=>{let n=note(r),stamp=getDate(r),contactRecord=kind==='due'&&r.dueTarget?r.dueTarget:r;return '<tr>'+cell('לקוח','<button type="button" class="person card-open" '+(kind==='buyer'?'data-review':'data-edit')+'="'+i+'">'+esc(r.name)+'</button>'+(displayBusinessName(r)?'<small>'+esc(displayBusinessName(r))+'</small>':''))+cell('טלפון',window.BSDPeopleContact.render(normPhone(contactRecord.phone,contactRecord.country_code)?'+'+normPhone(contactRecord.phone,contactRecord.country_code):contactRecord.phone,{table:contactRecord.table,id:contactRecord.id,name:contactRecord.name,blocked:!!contactRecord.is_archived||!!contactRecord.do_not_call}))+cell(dates[kind],esc(nice(stamp))+(kind==='buyer'&&matchedFor(r).length?'<small>התאמות · '+new Set(matchedFor(r).map(m=>m.business_id)).size+'</small>':''))+cell('סטטוס','<span class="tag '+(effectiveSigned(r,state.ev)?'ok':r.agreement_status===ACTIVE?'wait':'')+'">'+esc(effectiveSigned(r,state.ev)?SIGNED:r.agreement_status||'אין הסכם')+'</span><small>'+esc(kind==='due'?stat(r.dueTarget||r):stat(r))+'</small>')+cell(kind==='buyer'?'התאמות וסיכום':'סיכום',(kind==='buyer'?root.BSDBuyerReview.matchList(matchedFor(r),sentFor(r),reviewCatalog,r.type==='buyer'?i:null):'')+'<div class="note">'+esc(n?.note_text||r.summary||'אין תיעוד')+'</div>'+(n?'<small>הערה '+nice(n.created_at)+'</small>':'<small>סיכום בכרטיס</small>'))+cell('פעולות','<div class="action">'+(r.type==='buyer'&&r.side==='buyer'&&!r.is_archived?'<button class="green" data-review="'+i+'">מעקב עסקאות</button>':'')+(effectiveSigned(r,state.ev)?'<button type="button" data-view-signed="'+i+'">צפייה בהסכם החתום</button>':'')+'<button type="button" class="gold" data-edit="'+i+'">עדכן</button><button type="button" class="danger" data-hide="'+i+'">הסר מהמעקב</button><a class="btn" href="'+href(r)+'" target="_blank" rel="noopener">כרטיס</a>'+members(r).filter(m=>key(m)!==key(r)).map(m=>'<a class="btn" href="'+href(m)+'" target="_blank" rel="noopener">'+(m.table==='leads'?'ליד מקושר':m.table==='brokers'?'כרטיס מתווך':'עסק נוסף')+'</a>').join('')+'</div>')+'</tr>'}).join('');
box.innerHTML+='<div class="scroll"><table class="list"><colgroup><col style="width:19%"><col style="width:12%"><col style="width:11%"><col style="width:16%"><col style="width:27%"><col style="width:15%"></colgroup><thead><tr><th>לקוח / עסק</th><th>טלפון</th><th>'+dates[kind]+'</th><th>סטטוס</th><th>'+(kind==='buyer'?'עסקים בהתאמות וסיכום':'מה נאמר בשיחה / הערה')+'</th><th>פעולות</th></tr></thead><tbody>'+body+'</tbody></table></div>';box.querySelectorAll('[data-view-signed]').forEach(button=>button.onclick=()=>{
 const row=rows[Number(button.dataset.viewSigned)];
 const target=members(row).filter(m=>m.agreement_status===SIGNED).sort((a,b)=>String(signedDate(b,state.ev)||'').localeCompare(String(signedDate(a,state.ev)||'')))[0]||row;
 root.BSDSignedView.open(target.table,target.id,button);
});if(kind==='buyer')root.BSDBuyerReview.bindList(box,rows);box.querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>rows[+b.dataset.review].type==='buyer'?root.BSDBuyerReview.open(rows[+b.dataset.review],load,root.BSDBuyerReview.selected(b.closest('tr'))):edit(rows[+b.dataset.review]));box.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{const r=rows[+b.dataset.edit];edit(kind==='due'&&r.dueTarget?r.dueTarget:r)});box.querySelectorAll('[data-hide]').forEach(b=>b.onclick=()=>setVisibility(key(rows[+b.dataset.hide]),currentSignature(rows[+b.dataset.hide]),true));$('list').append(box)}
function renderHidden(){
 const filtered=[...state.rows.filter(r=>isHidden(r)&&search(r)).map(r=>({id:key(r),sig:currentSignature(r),name:r.name,subject:displayBusinessName(r),url:href(r)})),...state.tasks.filter(taskHidden).map(t=>({id:taskKey(t),sig:taskSignature(t),name:t.title,url:'tasks.html?open='+encodeURIComponent(t.id)})),...state.cal.filter(meetingHidden).map(e=>({id:meetingKey(e),sig:meetingSignature(e),name:e.title}))];
 if(!filtered.length)return;const box=document.createElement('details');box.className='panel';box.open=hiddenExpanded;
 box.innerHTML='<summary class="explain">'+filtered.length+' רשומות הוסרו מהמעקב בלבד</summary><div class="scroll"><table class="list"><tbody>'+filtered.map((e,i)=>'<tr><td>'+(e.url?'<a class="person card-name" href="'+esc(e.url)+'" target="_blank" rel="noopener">'+esc(e.name)+'</a>':'<strong>'+esc(e.name)+'</strong>')+(e.subject?'<small>'+esc(e.subject)+'</small>':'')+'</td><td><button type="button" data-restore="'+i+'">החזר למעקב</button></td></tr>').join('')+'</tbody></table></div>';
 box.addEventListener('toggle',()=>{hiddenExpanded=box.open});box.querySelectorAll('[data-restore]').forEach(b=>b.onclick=()=>{const e=filtered[+b.dataset.restore];void setVisibility(e.id,e.sig,false)});$('list').append(box);
}
async function setVisibility(id,sig,hidden){
 if(loading||visibilitySaving)return false;visibilitySaving=true;
 try{await visibility.set(id,sig,hidden);render();return true}
 catch(e){$('error').textContent='שמירת התצוגה לא אומתה: '+e.message;return false}
 finally{visibilitySaving=false}
}
function closeDialog(){if(!activeDialog)$('pop').close()}
function edit(r,task=null){const ag=isPending(r)&&!effectiveSigned(r,state.ev);let allowed=r.is_archived?['note','restore']:['note','spoken','no_answer','awaiting','meeting_set','meeting_held','not_interested','remind','defer','archive',...(ag?['agreement_pause','agreement_stop','agreement_resume']:[])];if(!task)allowed.push(isHidden(r)?'show_view':'hide_view');let el=$('dialogContents');el.innerHTML='<h2>'+esc(r.name)+'</h2><div class="muted">'+esc(r.subject)+' · '+esc(stat(r))+'</div>'+(task?'<p class="msg"><strong>תזכורת: </strong>'+esc(task.title)+' · '+esc(nice(task.due_date))+'<br>'+esc(task.description||'')+'</p>':'')+'<div class="row"><a class="btn" href="'+href(r)+'" target="_blank" rel="noopener">כרטיס מלא</a>'+(task?'<a class="btn" href="tasks.html?open='+encodeURIComponent(task.id)+'" target="_blank" rel="noopener">פרטי התזכורת</a>':'')+'</div><section class="card-history"><div class="row"><h3>כל התיעוד בכרטיס</h3><button id="historyReload" type="button">רענן תיעוד</button></div><div id="historyStatus" class="muted" role="status"></div><div id="historyContent" class="card-history-content"></div></section><div class="row">'+[['spoken','דיברתי'],['no_answer','לא ענה'],['awaiting','ממתין'],['remind','תזכורת'],['archive','לארכיון'],['agreement_stop','הפסק מעקב הסכם']].filter(([a])=>allowed.includes(a)).map(([a,l])=>'<button data-act="'+a+'">'+l+'</button>').join('')+'</div><label>הערה או הוראה חופשית<textarea id="editNote" rows="4" placeholder="דיברתי איתו, תזכיר לי בעוד יומיים"></textarea></label><button id="mic" type="button">🎙️ הכתבה</button><label>פעולה<select id="editAction">'+allowed.map(a=>'<option value="'+a+'">'+actions[a]+'</option>').join('')+'</select></label><div id="due" class="row" hidden><label>תאריך<input id="dueDay" type="date" min="'+dateKey()+'"></label><label>שעה<input id="dueTime" type="time" value="09:00"></label></div><div id="interpretation" class="muted"></div><div class="actions"><button id="save" class="gold">שמור ובצע</button><button id="cancel">ביטול</button></div><div id="saveResult" class="result" role="status"></div>';
let second=null,manual=false,requests=null;const ta=$('editNote'),select=$('editAction'),day=$('dueDay'),time=$('dueTime');function reset(){requests=null}function refresh(){ $('due').hidden=!dueActions.has(select.value)&&!second;$('interpretation').textContent='פעולה: '+actions[select.value]+(second?' וגם '+actions[second]:'')+(['hide_view','show_view'].includes(select.value)?' · התצוגה בלבד משתנה, בלי שינוי בכרטיס או בהסכם.':'') }
el.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{select.value=b.dataset.act;manual=true;second=null;reset();refresh()});select.onchange=()=>{manual=true;second=null;reset();refresh()};ta.oninput=()=>{reset();if(!manual){let q=interpret(ta.value,ag);select.value=allowed.includes(q.a)?q.a:'note';second=q.b;day.value=q.days!==null?shift(dateKey(),q.days):'';refresh()}};day.onchange=time.onchange=reset;refresh();const SR=root.SpeechRecognition||root.webkitSpeechRecognition;if(SR){$('mic').onclick=()=>{const rec=new SR();rec.lang='he-IL';rec.onresult=e=>{ta.value+=(ta.value?' ':'')+e.results[0][0].transcript;ta.oninput()};rec.onerror=()=>{$('saveResult').textContent='ההכתבה לא הצליחה'};rec.start()}}else $('mic').hidden=true;
$('cancel').onclick=closeDialog;
$('save').onclick=async()=>{if(activeDialog)return;let a=select.value,n=ta.value.trim(),needs=dueActions.has(a)||second;
if(['hide_view','show_view'].includes(a)){
 if(n){$('saveResult').textContent='פעולת תצוגה בלבד אינה שומרת הערה. נקה את ההערה או שמור אותה בנפרד.';return}
 activeDialog=true;el.querySelectorAll('button,input,select,textarea').forEach(e=>e.disabled=true);$('saveResult').textContent='שומר את התצוגה בלבד…';
 try{
  const ok=await setVisibility(key(r),currentSignature(r),a==='hide_view');
  if(!ok)throw Error('העדפת המעקב לא נשמרה');
  activeDialog=false;$('pop').close();
 }catch(e){$('saveResult').textContent='שמירת התצוגה לא אומתה: '+e.message}
 finally{activeDialog=false;el.querySelectorAll('button,input,select,textarea').forEach(e=>e.disabled=false)}
 return;
}
if(needs&&!day.value){$('saveResult').textContent='בחר תאריך מדויק';return}if(['note','archive','not_interested'].includes(a)&&!n){$('saveResult').textContent='כתוב הערה או סיבה';return}if(['archive','restore','agreement_stop'].includes(a)&&!confirm(actions[a]+' עבור '+r.name+'?'))return;
if(!requests)requests=[{request:crypto.randomUUID(),action:a,note:n,due:dueActions.has(a)?day.value:null,time:dueActions.has(a)&&a!=='agreement_pause'?time.value||null:null},...(second?[{request:crypto.randomUUID(),action:second,note:'',due:day.value,time:time.value||null}]:[])];
activeDialog=true;el.querySelectorAll('button,input,select,textarea').forEach(e=>e.disabled=true);$('saveResult').className='result';$('saveResult').textContent='שומר ומאמת בכרטיס…';try{
const {data,error}=await db.rpc('bsd_followup_apply_batch',{p_table:r.table,p_id:r.id,p_actions:requests});if(error)throw Error(error.message);if(!Array.isArray(data)||data.length!==requests.length||data.some(x=>!x.ok||x.id!==r.id||!x.note_id))throw Error('לא התקבל אישור מלא');
for(let i=0;i<data.length;i++){const x=data[i],written=requests[i].note;let nt=await db.from('record_notes').select('id,record_id,table_name,note_text').eq('id',x.note_id).single();if(nt.error||nt.data?.record_id!==r.id||nt.data?.table_name!==r.table||(written&&!String(nt.data?.note_text||'').includes(written)))throw Error('ההערה לא אומתה בכרטיס המקורי');if(x.task_id){let tr=await db.from('tasks').select('id,due_date').eq('id',x.task_id).single();if(tr.error||tr.data?.due_date!==day.value)throw Error('המשימה לא אומתה')}}
if(root.BSDDataCache)for(let v of ['rows:businesses','rows:leads','businesses-page','leads-page','app-page','matches-page'])try{root.BSDDataCache.remove(v,profile.id)}catch(_){}
$('saveResult').textContent=data.some(x=>x.task_id)?'נשמר ואומת בכרטיס. משימה נוצרה וממתינה לסנכרון גוגל.':'נשמר ואומת בכרטיס';$('saveResult').style.color='#b4f0c9';await new Promise(resolve=>setTimeout(resolve,850));activeDialog=false;$('pop').close();await load();
}catch(e){$('saveResult').className='result error';$('saveResult').textContent='לא אומתה שמירה: '+e.message+'. ניתן לנסות שוב ללא כפילות.'}finally{activeDialog=false;el.querySelectorAll('button,input,select,textarea').forEach(e=>e.disabled=false)}};
$('pop').showModal();attachHistory(r)}
function tasks(title,rows){
 let p=document.createElement('section');p.className='panel';let term=$('search').value.trim().toLowerCase();
 const linked=t=>taskRecord(t,state.rows,state.ops);
 rows=rows.filter(t=>{const r=linked(t);return !term||[t.title,t.description,r?.name,r?.subject,r?.phone].some(x=>String(x||'').toLowerCase().includes(term))});
 p.innerHTML='<h2>'+esc(title)+'<span class="count">'+rows.length+'</span></h2>'+(!rows.length?'<div class="empty">אין משימות פתוחות בטווח</div>':'<div class="scroll"><table class="list"><thead><tr><th>תזכורת / לקוח</th><th>מועד</th><th>מהות שיחה / הערה</th><th>יומן</th><th>פעולה</th></tr></thead><tbody>'+rows.map((t,i)=>{
  const o=state.ops.find(x=>x.task_id===t.id),r=linked(t),n=r&&state.notes.get(key(r));
  return '<tr><td data-label="משימה">'+(r?'<button type="button" class="person card-open" data-task-card="'+i+'">'+esc(r.name)+'</button>':'<strong>'+esc(t.title)+'</strong>')+(r?'<small>'+esc(t.title)+'</small>':'')+'<small>'+esc(t.description||'')+'</small></td><td data-label="מועד">'+nice(t.due_date)+' '+esc(t.due_time?.slice(0,5)||'')+'</td><td data-label="תיעוד">'+(r?'<div class="note">'+esc(n?.note_text||r.summary||'פתח את הכרטיס לכל התיעוד')+'</div><small>'+esc(n?'הערה בטווח הדוח · '+nice(n.created_at):'סיכום בכרטיס')+'</small>':'<small>לא נמצא קישור ישיר לכרטיס</small>')+'</td><td data-label="יומן">'+esc(o?({synced:'סונכרן',pending:'ממתין לסנכרון',error:'תקלה בסנכרון',none:'משימת CRM'})[o.calendar_state]:'משימת CRM')+'</td><td><div class="action">'+(r?'<button type="button" class="gold" data-task-card="'+i+'">פתח ועדכן כרטיס</button>':'')+'<a class="btn" href="tasks.html?open='+encodeURIComponent(t.id)+'">פרטי משימה</a><button type="button" class="danger" data-task-hide="'+i+'">הסר מהמעקב</button></div></td></tr>';
 }).join('')+'</tbody></table></div>');
 p.querySelectorAll('[data-task-card]').forEach(b=>b.onclick=()=>{const t=rows[+b.dataset.taskCard],r=linked(t);if(r)edit(r,t)});
 p.querySelectorAll('[data-task-hide]').forEach(b=>b.onclick=()=>{const t=rows[+b.dataset.taskHide];void setVisibility(taskKey(t),taskSignature(t),true)});$('list').append(p)
}
function meetings(rows){let p=document.createElement('section');p.className='panel';let stale=calendarStale(state.sync);let q=$('search').value.trim().toLowerCase();rows=rows.filter(e=>!q||String(e.title).toLowerCase().includes(q));p.innerHTML='<h2>פגישות היום מתוך יומן גוגל <span class="count">'+(stale?'לא אומת':rows.length)+'</span></h2><p class="explain">'+(stale?'נתוני היומן אינם עדכניים. סנכרון אחרון: '+esc(state.sync?.synced_at?nice(state.sync.synced_at)+' '+hh(state.sync.synced_at):'לא תועד')+'. אין להסיק שאין פגישות; שליחה מושבתת עד סנכרון.':'סונכרן היום '+hh(state.sync.synced_at)+' · הרשימה הזו תמיד מציגה היום, ללא קשר לטווח דוח המעקב.')+'</p>'+(!rows.length?'<div class="empty">'+(stale?'לא ניתן לאמת פגישות היום':'אין פגישות עסקיות מיובאות להיום')+'</div>':'<div class="scroll"><table class="list"><thead><tr><th>פגישה</th><th>שעה</th><th>מיקום</th><th>תזכורת</th></tr></thead><tbody>'+rows.map((e,i)=>'<tr><td data-label="פגישה"><strong>'+esc(e.title)+'</strong></td><td data-label="שעה">'+hh(e.start_at)+' עד '+hh(e.end_at)+'</td><td data-label="מיקום">'+esc(e.location||'לא נרשם')+'</td><td><button class="green" data-meeting="'+i+'" '+(stale?'disabled':'')+'>שלח תזכורת</button> <button type="button" class="danger" data-meeting-hide="'+i+'">הסר מהמעקב</button></td></tr>').join('')+'</tbody></table></div>');p.querySelectorAll('[data-meeting-hide]').forEach(b=>b.onclick=()=>{const e=rows[+b.dataset.meetingHide];void setVisibility(meetingKey(e),meetingSignature(e),true)});p.querySelectorAll('[data-meeting]').forEach(b=>b.onclick=()=>meetingDialog(rows[+b.dataset.meeting]));$('list').append(p)}
function meetingDialog(e){const el=$('dialogContents'),phones=phoneInTitle(e.title),available=state.rows.filter(r=>!r.is_archived&&normPhone(r.phone,r.country_code)),matches=available.filter(r=>phones.includes(normPhone(r.phone,r.country_code)));el.innerHTML='<h2>תזכורת לפגישה היום</h2><p>'+esc(e.title)+'<br>'+hh(e.start_at)+' · '+esc(e.location||'')+'</p><label>בחר כרטיס ונמען<select id="recipient"><option value="">בחר לקוח</option>'+available.map(r=>'<option value="'+esc(key(r))+'" '+(matches.length===1&&key(r)===key(matches[0])?'selected':'')+'>'+esc(r.name+' · '+displayPhone(r.phone,r.country_code))+'</option>').join('')+'</select></label><label>נוסח ההודעה<textarea id="message" rows="4"></textarea></label><div class="actions"><button class="green" id="personal">וואטסאפ אישי</button><button class="green" id="api">WhatsApp 077</button><button id="closeMeeting">ביטול</button></div><div id="meetingResult" class="result"></div>';
const sel=$('recipient'),msg=$('message'),get=()=>available.find(r=>key(r)===sel.value);function change(){let r=get(),en=r?.owner_language==='en',first=recipientFirstName(r);msg.value=en?'Hello'+(first?' '+first:'')+', a friendly reminder of our meeting today at '+hh(e.start_at)+(e.location?' at '+e.location:'')+'. Please confirm. BSD':'שלום'+(first?' '+first:'')+', תזכורת לפגישתנו היום בשעה '+hh(e.start_at)+(e.location?' במיקום '+e.location:'')+'. אשמח לאישור הגעה. ברוך, BSD';$('personal').disabled=!r;$('api').disabled=!r||!root.BSDWhatsApp?.enabled()}sel.onchange=change;change();$('closeMeeting').onclick=closeDialog;
$('personal').onclick=()=>{let r=get();if(r&&msg.value.trim()&&confirm('לפתוח הודעה לנמען '+r.name+'?')){root.open('https://wa.me/'+normPhone(r.phone,r.country_code)+'?text='+encodeURIComponent(msg.value),'_blank','noopener,noreferrer');$('meetingResult').textContent='נפתח וואטסאפ. יש לאשר שליחה שם.'}};
$('api').onclick=async()=>{let r=get();if(!r||!msg.value.trim())return;$('api').disabled=true;try{let ok=await root.BSDWhatsApp.sendPackage({table:r.table,id:r.id},'text',{phone:'+'+normPhone(r.phone,r.country_code),text:msg.value,language:r.owner_language});$('meetingResult').textContent=ok?'הספק קיבל את הבקשה. אישור מסירה בכרטיס.':'השליחה לא אושרה. אפשר להשתמש בוואטסאפ האישי.'}finally{$('api').disabled=false}};$('pop').showModal()}
async function init(){db=root.supabaseClient;try{let s=await db.auth.getSession();if(!s.data?.session){location.replace('login.html?next=followup-center');return}profile=await requireAuth();root.CURRENT_PROFILE=profile;if(!profile||profile.role!=='admin'||profile.status!=='active'){$('auth').textContent='הגישה למרכז המעקב מוגבלת למנהל פעיל';return} $('auth').hidden=true;$('main').hidden=false;visibility=V.create(db,profile.id);root.BSDFollowupInvoices?.init(db,profile,render);$('from').value=range.from;$('to').value=range.to;$('reload').onclick=load;$('search').oninput=render;$('pop').addEventListener('cancel',e=>{if(activeDialog)e.preventDefault()});
document.querySelectorAll('[data-days]').forEach(b=>b.onclick=()=>{if(loading)return;allBuyers=false;mode=b.dataset.days;document.querySelectorAll('[data-days]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));$('dates').hidden=mode!=='custom';if(mode!=='custom'){range=rangeFor(+mode);$('from').value=range.from;$('to').value=range.to;load()}});
$('applyRange').onclick=()=>{if(loading)return;const from=$('from').value,to=$('to').value;if(!from||!to||from>to){$('error').textContent='בחר טווח תאריכים תקין';return}range={from,to};load()};await load();root.BSDReportingLive.start(db,'followup',load,{ready:()=>!activeDialog&&!document.querySelector('dialog.br')&&!$('pop').open&&!loading&&!visibilitySaving});
}catch(e){$('auth').textContent='לא ניתן לפתוח את מרכז המעקב: '+e.message}}
if(typeof module!=='undefined'&&module.exports)module.exports={dueCallRows,dueMember,actionableTasks,calendarStale,rollingRange,followupBlocked,dateKey,shift,rangeFor,within,interpret,normPhone,phoneInTitle,sentDate,signedDate,isPending,recipientFirstName,localPhone,displayPhone,canonicalRows,lead,business,broker,displayBusinessName,recordSignature,taskSignature,meetingSignature,olderPending,effectiveSigned,taskRecord,historyEntries,historyHtml,readCardHistory};else root.addEventListener('DOMContentLoaded',init)
})(typeof window==='undefined'?globalThis:window);


