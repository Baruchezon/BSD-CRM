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
function nameVariants(b){
 const name=String(b.internal_name||'');
 const variants=[name.split(/[(,|]/)[0],name.replace(/\([^)]*\)/g,' ')];
 if(b.city&&name.endsWith(' '+b.city))variants.push(name.slice(0,-b.city.length));
 return variants.filter(v=>!(/^(?:עסק|עסק למכירה|חנות|מסעדה|בית קפה|מפעל|מאפייה|מוסך|נדלן|כללי|חברה|מסחר|לא ידוע|ללא שם|מרכז|מזון|השקעה|שירותים)$/.test(norm(v))));
}
function mentions(text,biz){
 const s=' '+norm(text)+' ';
 return biz.filter(b=>[b.internal_name,...nameVariants(b),b.anon_display_name,b.anonymous_name,b.business_number,b.safe,b.safe?.replace(/^ה/,'')]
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
function greetingName(raw){
 const n=String(raw||'').trim().replace(/^(?:מר|גברת|גב׳|ד״ר|ד"ר)\s+/,'');
 if(/^(?:ללא שם|לא ידוע|לא נמסר|unknown|[+0-9])/i.test(n))return '';
 return n.split(/[\s,;(]+/)[0];
}
function publicLabel(b){
 const name=String(b.internal_name||'').trim().replace(/\s+/g,' ');
 return name&&!/@|https?:|(?:\d[ .()\-]*){7}|\bBSD-B-\d/i.test(name)?name:(b.safe||b.anon_display_name||'');
}
function draft(name,picks){
 if(!picks.length)return '';
 const items=picks.map(p=>p.label),first=greetingName(name);
 const names=items.length===1?items[0]:items.slice(0,-1).join(', ')+' ו'+items.at(-1);
 const wait=picks.every(p=>p.kind==='wait'),again=picks.every(p=>p.again);
 const ask=wait?'זכרתי שרצית קצת זמן לחשוב. מה דעתך בינתיים?':again?'רציתי לשמוע אם יש חדש ואיך זה נראה לך.':
  items.length===1?'יצא לך לעבור על הפרטים? מה דעתך?':'יצא לך לעבור על הפרטים? יש עסק שמעניין אותך במיוחד?';
 return 'היי'+(first?' '+first:'')+', מה שלומך?\n\nשלחתי לך בזמנו את הפרטים על '+names+'.\n'+ask+
  '\n\nיש לך שאלות? אם יש משהו שתרצה שאבדוק או אעדכן לגביו, אשמח לעזור.\n\nתודה, אני לרשותך,\nברוך';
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
// Delivery, evidence in narrative text, and interest are different facts.
// Never assign a generic buyer note to a match merely because it is the only one.
function deliverySignal(raw){
 const s=norm(raw);
 if(!s||/[?？]/.test(raw)||/לבדוק אם|אם נשלח|האם |ייתכן|לא ברור|לא ידוע|אין אישור|לא אומת|לא בטוח|לא מצוין|לא צוין|לא צויין|נמסר על ידי|נמסר עי|ממקור אחר|דרך מתווך אחר|ממישהו אחר|לא מאומת|נכשל|טרם |עדיין לא |לא (?:הועבר|העבר|נשלח|שלח|קיבל|קבל|נמסר|הוצג)|טרם קיבל|כדי ש|לא קיבל|לא קבל|ביקש ש|נא לשלוח|צריך לשלוח|ממתין לקבל|נשלח הסכם|שלחתי הסכם|הסכם נשלח|לחתי[מם]|לבעל העסק|לעורך דין|למוכר|למתווך|לסוכן|חקר רקע|מייל תזכורת|תזכורת לפגישה|מעקב קונים/.test(s))return false;
 const verb=/(?:^| )ו?(?:ש?נשלח(?:ה|ו)?|ש?שלחתי|ש?שלחנו|ש?העברתי|ש?העברנו|ש?הועבר(?:ה|ו)?|ש?קיבל(?:תי|ה|ו)?|ש?קבל(?:תי|ה|ו)?|ש?נמסר(?:ו|ה)?|ש?הוצג(?:ה|ו)?|ש?הצגתי|ש?הצגנו|ש?הופנה|ש?הפניתי|ש?הפנינו)(?: |$)/;
 const material=/(?:חומר|תמצית|מתווה העסק|דוח|דו ח|דו[״"]ח|קבצים|קובץ|מצגת|קישור|לינק|תקציר|נתוני|מסמכי|ניירות|פירוט|מידע|פרטים|פרופיל|עסק(?:ה|ים)?(?: |$)|הצעה|אנונימי|תיק מכירה|הזדמנות|מסמך)/;
 return verb.test(s)&&!/(?:הסכם|חשבונית|הזמנה|חתימה|סודיות|קורות חיים|תשלום|לחתום|הודעת וואטסאפ|לקוח חדש|הועבר לטיפול|פרטי הקונה|פרטי הלקוח)/.test(s)&&
   (material.test(s)||/(?:הצגתי|הוצג|הועברה? (?:לו|לה|לקונה)|נשלחה? (?:לו|לה|לקונה)|העברתי (?:לו|לה|לקונה)|שלחתי (?:לו|לה|לקונה)|הפניתי (?:אותו|אותה)|הופנה ל)/.test(s));
}
function makeCatalog(businesses){
 const byId=new Map(),terms=new Map();
 for(const b of businesses){
   if(b.is_test)continue;
   byId.set(b.id,b);
   const names=[b.internal_name,...nameVariants(b),b.business_number,b.anonymous_name,b.anon_display_name];
   for(const n of names){
     const key=norm(n);
     if(key.length<3||/^(?:עסק|עסק למכירה|חנות|מסעדה|בית קפה|מפעל|מאפייה|מוסך|נדלן|כללי|חברה|מסחר|לא ידוע|ללא שם|מרכז|מזון|השקעה|שירותים)$/.test(key))continue;
     if(!terms.has(key))terms.set(key,new Set());
     terms.get(key).add(b.id);
   }
 }
 const unique=[...terms].filter(([,ids])=>ids.size===1).map(([name,ids])=>[name,[...ids][0]]).sort((a,b)=>b[0].length-a[0].length);
 function lookup(text){
   let s=' '+norm(text)+' ';
   const hit=new Set();
   for(const [name,id] of unique){
     if(!s.includes(name+' '))continue;
     for(const prefix of ['','ב','ל','ה','ו','מ','ש','ול','וב','מה','בה','לה','שה','וה','את ה']){
       const token=' '+prefix+name+' ';
       if(s.includes(token)){hit.add(id);s=s.replaceAll(token,' ');break}
     }
   }
   return [...hit];
 }
 return {byId,lookup};
}
function discover({businesses,rows,cards,matches,reports,events,logs}){
 const {byId,lookup}=makeCatalog(businesses),items=new Map(),unresolved=[];
 const rank={mention:0,narrative:1,confirmed:2,sent:3};
 function add(id,kind,source,text,at,sentAt){
   const b=byId.get(id);
   if(!b)return;
   let item=items.get(id);
   if(!item){
     item={...b,evidence:[],kind,seen:null,sent:null};
     items.set(id,item);
   }
   if(rank[kind]>rank[item.kind])item.kind=kind;
   if(time(at)>time(item.seen))item.seen=at;
   if(time(sentAt)>time(item.sent))item.sent=sentAt;
   const excerpt=String(text||'').trim();
   if(!item.evidence.some(x=>x.source===source&&x.text===excerpt))item.evidence.push({kind,source,text:excerpt,at});
 }
 for(const r of combine(rows))add(r.business_id,'sent','תיעוד העברת חומר','',r.sent_at,r.sent_at);
 for(const r of matches)add(r.business_id,'mention','התאמה',r.status,r.status_changed_at||r.created_at);
 for(const r of reports)add(r.business_id,'mention','דוח התאמות',r.status,r.status_changed_at||r.created_at);
 for(const c of cards){
   if(c.business_id)add(c.business_id,'mention','עסק מקושר בכרטיס','');
   for(const number of c.matched_business_numbers||[]){
     const b=businesses.find(x=>x.business_number===number);
     if(b)add(b.id,'mention','מספר עסק בכרטיס',number);
   }
 }
 for(const h of logs)for(const id of h.business_ids||[]){
   if(h.decision!=='cancelled')add(id,'mention','היסטוריית מעקב','',h.created_at);
 }
 for(const e of events){
   if(!e.text)continue;
   if(e.manualId&&byId.has(e.manualId)){
     add(e.manualId,'confirmed',e.source,e.text,e.at);continue;
   }
   for(const part of String(e.text).split(/(?:[;!\n•]|[.]\s+|\s+אבל\s+|\s+לעומת זאת\s+)/)){
     const text=part.trim();
     if(!text)continue;
     const named=lookup(text);
     const ids=e.business?[e.business]:named;
     const clear=e.delivered||deliverySignal(text);
     const reliable=ids.length===1&&(!named.length||named.length===1&&ids.includes(named[0]));
     if(clear&&!reliable&&!e.business&&!unresolved.some(x=>x.text===text))unresolved.push({source:e.source,text,at:e.at});
     for(const id of ids){
       const kind=e.delivered?'sent':clear&&reliable?'narrative':'mention';
       add(id,kind,e.source,text,e.at,e.delivered?e.at:null);
     }
   }
 }
 const biz=[...items.values()];
 for(const b of biz){
   b.evidence.sort((x,y)=>rank[y.kind]-rank[x.kind]||time(y.at)-time(x.at));
   b.review=b.kind==='mention';
   if(b.kind==='narrative'&&b.evidence.some(e=>/(?:עדיין לא נשלח|טרם נשלח|לא נשלח (?:לו |לה |לקונה )?(?:חומר|פרטים|מידע)|לא קיבל (?:חומר|פרטים|מידע))/.test(norm(e.text))))b.review=true;
 }
 biz.sort((x,y)=>Number(x.review)-Number(y.review)||rank[y.kind]-rank[x.kind]||time(y.sent||y.seen)-time(x.sent||x.seen));
 return {biz,unresolved};
}
function snapshotEvents(snapshots,map){
 const events=[];
 for(const report of snapshots){
   if(report.deleted_at||!Array.isArray(report.snapshot?.buyers))continue;
   for(const entry of report.snapshot.buyers){
     const business=map.get(entry.match_id);
     if(!business||business!==report.business_id)continue;
     const push=(text,at,delivered=false)=>{if(text)events.push({source:'דוח פעילות בהתאמה',text,at,business,delivered})};
     if(entry.material_sent_at)push(entry.material_type||'הועבר חומר',entry.material_sent_at,true);
     push(entry.buyer_response,entry.created_at);push(entry.drop_reason,entry.created_at);
     for(const item of Array.isArray(entry.activity)?entry.activity:[]){
       push(item.description,item.date);push(item.note,item.date);
     }
     for(const item of Array.isArray(entry.meetings)?entry.meetings:[])push(item.summary_text||item.summary,item.meeting_date||item.date);
   }
 }
 return events;
}

// Both the list and the buyer dialog read the same records as matches-workspace.
// Compare by record IDs only. A name or a phone can belong to multiple buyers.
const listFields='id,buyer_id,business_id,counterparty_type,status,status_changed_at,created_at,updated_at,last_action,last_action_at,material_sent_at,material_type,vip_email_sent_at';
async function readMatches(ids){
 const details=',buyer_response,notes,meeting_summary,stopped_reason,report_log,report_profile,match_reason,match_source,final_result,next_action,next_action_at,report_next,report_next_at';
 const where=q=>ids?q.in('buyer_id',ids):q.not('buyer_id','is',null);
 const [direct,reports]=await Promise.all([
   read('matches',listFields+(ids?details:''),where),
   read('rpt_matches','id,buyer_id,business_id,business_name,business_number,updated_at,status,status_changed_at,created_at,buyer_response,final_result,last_action,last_action_at',where)
 ]);
 const ignored=new Set(direct.filter(m=>m.counterparty_type==='broker').map(m=>m.id));
 const belongs=m=>!!m.id&&!!m.buyer_id&&!!m.business_id&&!ignored.has(m.id)&&(!ids||ids.includes(m.buyer_id));
 return {matches:direct.filter(belongs),reports:reports.filter(belongs)};
}
function indexMatches({matches,reports},businesses){
 const catalog=new Map(businesses.map(b=>[b.id,b]));
 const records=new Map(),byBuyer=new Map();
 for(const [rows,direct] of [[reports,false],[matches,true]]){
   for(const m of rows){
     const b=catalog.get(m.business_id);
     if(!b||b.is_test||m.counterparty_type==='broker'||!m.buyer_id)continue;
     const old=records.get(m.id);
     if(old&&(old.business_id!==m.business_id||old.buyer_id!==m.buyer_id))
       throw Error('פרטי ההתאמה השתנו בזמן הבדיקה. יש לרענן את הרשימה.');
     records.set(m.id,{...old,...m,direct,business_name:b.internal_name||b.anon_display_name||old?.business_name||m.business_name||'עסק ללא שם',business_number:b.business_number||m.business_number||old?.business_number});
   }
 }
 for(const m of records.values()){
   if(!byBuyer.has(m.buyer_id))byBuyer.set(m.buyer_id,[]);
   byBuyer.get(m.buyer_id).push(m);
 }
 for(const list of byBuyer.values())list.sort((a,b)=>time(b.updated_at||b.created_at)-time(a.updated_at||a.created_at));
 return byBuyer;
}
function matchLink(m,label){
 const detail=[m.status,m.created_at?'התאמה מיום '+when(m.created_at):'',m.material_sent_at?'חומר נשלח ביום '+when(m.material_sent_at):'',m.vip_email_sent_at?'דיוור VIP ביום '+when(m.vip_email_sent_at):''].filter(Boolean);
 return '<a class="br-match" target="_blank" rel="noopener" href="match-detail.html?id='+encodeURIComponent(m.id)+'"><strong>'+esc(label)+'</strong> ↗'+
  (detail.length?'<span>'+esc(detail.join(' · '))+'</span>':'')+'</a>';
}
const stopStatuses=['הקונה לא מעוניין','לא מתאים לקונה','נסגר ללא עסקה','עסקה הושלמה','הוקפא'];
function quickItems(rows,transfers,catalog){
 const grouped=new Map();
 for(const m of rows){
   if(!grouped.has(m.business_id))grouped.set(m.business_id,[]);
   grouped.get(m.business_id).push(m);
 }
 const deliveries=new Map(combine(transfers).map(t=>[t.business_id,t]));
 return [...new Set([...deliveries.keys(),...grouped.keys()])].flatMap(id=>{
   const matches=grouped.get(id)||[],t=deliveries.get(id),biz=catalog.get(id);
   if(biz?.is_test||(!biz&&!matches.length))return [];
   const label=publicLabel(biz||{internal_name:matches[0].business_name});
   const lock=matches.find(m=>stopStatuses.includes(m.status));
   return [{id,label,matches,lock,delivery:t}];
 });
}
function matchList(rows,transfers=[],catalog=new Map(),index=null){
 const items=quickItems(rows,transfers,catalog);
 if(!items.length)return '';
 const lines=items.map(({id,label,matches,lock,delivery})=>{
   const check=index!==null&&label&&!lock?'<input type="checkbox" data-br-pick value="'+esc(id)+'">':'';
   const status=lock?.status||(delivery?'נשלח'+(delivery.sent_at?' · '+when(delivery.sent_at):''):'התאמה · יש לבדוק אם נשלח');
   return '<div class="br-choice"><label>'+check+'<strong>'+esc(label||'עסק ללא שם')+'</strong></label>'+
   '<small>'+esc(status)+'</small>'+matches.map(m=>matchLink(m,'פתח התאמה')).join('')+'</div>';
 });
 return '<div class="br-links" data-br-row="'+esc(index)+'">'+lines.join('')+
   (index===null?'':'<div data-br-preview hidden><div class="br-text" dir="auto"></div><button type="button" data-review="'+index+'">בדיקה ושליחה בוואטסאפ</button></div>')+'</div>';
}
function selected(container){
 return Array.from(container.querySelectorAll('[data-br-pick]:checked'),input=>({id:input.value,label:input.nextElementSibling.textContent}));
}
function bindList(box,rows){
 for(const container of box.querySelectorAll('[data-br-row]')){
   const buyer=rows[Number(container.dataset.brRow)],panel=container.querySelector('[data-br-preview]');
   if(!panel||!buyer)continue;
   container.onchange=()=>{
     const items=selected(container);
     panel.hidden=!items.length;
     panel.querySelector('.br-text').textContent=draft(buyer.first_name||buyer.full_name,items);
   };
 }
}
async function load(buyer){
 const ids=(buyer.members||[buyer]).filter(b=>!b.table||b.table==='leads'&&b.side==='buyer').map(b=>b.id);
 const byBuyer=q=>q.in('buyer_id',ids);
 const calls=filter=>read('phone_calls','id,ai_gist,ai_body,transcript,started_at',q=>filter(q).eq('is_hidden',false).eq('is_test',false));
 const messages=filter=>read('whatsapp_messages','id,lead_id,client_request_id,direction,message_text,media_filename,status,sent_at,created_at,received_at,ambiguous_match,is_test',q=>filter(q).eq('is_test',false));
 const [cards,rows,matchData,notes,meetings,direct,linked,api,manual,logs,convs,businesses]=await Promise.all([
  read('leads','id,first_name,full_name,phone,type,lead_side,is_archived,is_test,phone_wa_active,whatsapp_opt_out_at,whatsapp_opt_in_at,updated_at,notes,intake_conversation_summary,intake_conversation_notes,intake_customer_wants,intake_important_details,meeting_summary,current_business_info,business_id,matched_business_numbers,business_name,lead_business_label,requested_field,public_description',q=>q.in('id',ids)),
  transfers(ids),
  readMatches(ids),
  read('record_notes','id,note_text,created_at',q=>q.eq('table_name','leads').in('record_id',ids)),
  read('match_meetings','id,business_id,meeting_date,summary_text,decisions,notes,raw_transcript',q=>byBuyer(q).is('deleted_at',null)),
  calls(q=>q.in('lead_id',ids)),Promise.all(ids.map(id=>calls(q=>q.contains('existing_lead_ids',[id])))),
  messages(q=>q.in('lead_id',ids)),
  read('whatsapp_send_log','id,template_key,confirmed_sent,message_text,opened_at,confirmed_at',q=>q.eq('entity_type','lead').in('entity_id',ids)),
  read(journal,'*',byBuyer),
  read('whatsapp_conversations','id',q=>q.eq('record_table','leads').in('record_id',ids).eq('ambiguous',false)),
  read('businesses','id,internal_name,business_number,anon_display_name,anonymous_name,field,category,subcategory,city,owner_name,is_test')
 ]);
 const card=cards.find(c=>c.id===buyer.id),W=root.BSDWhatsApp;
 if(!card||cards.length!==ids.length||card.is_archived||card.is_test||card.type!=='buyer'||card.lead_side==='seller'||
   cards.some(c=>W.normalize077(c.phone)!==W.normalize077(buyer.phone)))throw Error('פרטי הקונה השתנו. יש לרענן את הרשימה.');
 const {matches,reports}=matchData;
 const index=indexMatches(matchData,businesses);
 const checked=ids.flatMap(id=>index.get(id)||[]);
 const map=new Map(checked.map(m=>[m.id,m.business_id])),mids=[...map.keys()];
 const unavailable=matches.some(m=>!map.has(m.id)&&!businesses.some(b=>b.id===m.business_id&&b.is_test));
 if(unavailable)throw Error('חסרים פרטי עסק מההתאמות. יש לרענן לפני פנייה לקונה.');
 const [snapshots,activities,mnotes,changes,extra]=await Promise.all([
  group('business_client_reports','id,business_id,snapshot,deleted_at','business_id',[...new Set([...map.values()].filter(Boolean))],q=>q.is('deleted_at',null)),
  group('match_activity_log','id,match_id,occurred_at,description,buyer_response,note,action_type','match_id',mids,q=>q.is('deleted_at',null)),
  group('record_notes','id,record_id,created_at,note_text','record_id',mids,q=>q.eq('table_name','matches')),
  group('match_status_history','id,match_id,status,changed_at,note','match_id',mids),
  convs.length?messages(q=>q.in('conversation_id',convs.map(c=>c.id)).eq('direction','inbound').is('lead_id',null).is('business_id',null).is('broker_id',null)):[]
 ]);
 const events=snapshotEvents(snapshots,map);
 function add(source,at,business,...parts){
   for(const text of parts)if(text&&!/^מעקב קונים ·|^תיעוד וואטסאפ ·/.test(String(text)))events.push({source,at,business,text});
 }
 for(const c of cards){
   add('כרטיס הקונה',null,null,c.notes,c.intake_customer_wants,c.intake_important_details,c.current_business_info,c.business_name,c.lead_business_label,c.requested_field,c.public_description);
   add('סיכום בכרטיס הקונה',null,null,c.meeting_summary,c.intake_conversation_summary,c.intake_conversation_notes);
 }
 for(const n of notes){
   const prefix='מעקבי קונים · אישרתי שהעברתי לקונה את העסק ';
   if(n.note_text?.startsWith(prefix)){
     const name=n.note_text.slice(prefix.length);
     const hit=businesses.filter(b=>(b.business_number||b.internal_name)===name);
     if(hit.length===1){events.push({source:'אישור ידני בכרטיס',manualId:hit[0].id,text:n.note_text,at:n.created_at});continue}
   }
   add('הערה בכרטיס',n.created_at,null,n.note_text);
 }
 for(const c of new Map([...direct,...linked.flat()].map(c=>[c.id,c])).values())add('שיחה',c.started_at,null,c.ai_gist,c.ai_body,c.transcript);
 for(const m of meetings)add('פגישה',m.meeting_date,m.business_id,m.summary_text,m.decisions,m.notes,m.raw_transcript);
 for(const a of activities)add('פעילות בהתאמה',a.occurred_at,map.get(a.match_id),a.buyer_response,a.note,a.description,a.action_type);
 for(const n of mnotes)add('הערה בהתאמה',n.created_at,map.get(n.record_id),n.note_text);
 for(const h of changes)add('שינוי בהתאמה',h.changed_at,map.get(h.match_id),h.status,h.note);
 for(const m of [...api,...extra])if(m.direction==='inbound'&&!m.ambiguous_match)add('וואטסאפ נכנס',m.received_at||m.created_at,null,m.message_text);
 for(const r of reports){
   add('דוח התאמות',r.last_action_at,r.business_id,r.last_action);
   add('דוח התאמות',r.status_changed_at,r.business_id,r.buyer_response,r.final_result);
 }
 for(const m of matches){
   add('יומן דוח ההתאמה',null,m.business_id,m.report_log);
   add('פרטי ההתאמה',null,m.business_id,m.report_profile,m.match_reason,m.match_source,m.final_result);
   add('תגובת הקונה בהתאמה',m.status_changed_at,m.business_id,m.buyer_response,m.notes,m.meeting_summary,m.stopped_reason);
   add('פעולה בהתאמה',m.last_action_at,m.business_id,m.last_action);
   add('סטטוס בהתאמה',m.status_changed_at,m.business_id,m.status);
 }
 const {biz,unresolved}=discover({businesses,rows,cards,matches,reports,events,logs});
 const byDeal=new Map(biz.map(b=>[b.id,b]));
 for(const m of checked){
   const deal=byDeal.get(m.business_id);
   if(!deal)throw Error('לא ניתן להציג את כל ההתאמות. יש לרענן את הכרטיס.');
   (deal.matchRows??=[]).push(m);
   // Tasks are plans. They are displayed separately and never prove delivery.
   if(m.material_type)deal.evidence.push({source:'סוג החומר בהתאמה',text:m.material_type,at:m.material_sent_at});
   for(const [label,action,at] of [['הפעולה הבאה',m.next_action,m.next_action_at],['המשך טיפול בדוח',m.report_next,m.report_next_at]]){
     if(action)deal.evidence.push({source:label,text:action,at});
   }
 }
 for(const b of biz)b.safe=root.BSDBuyerFollowup.description(b,root.BSDBrokerFollowup.describe);
 const {findings,unknown}=analyse(biz,events.filter(e=>!e.manualId&&e.source!=='פרטי ההתאמה').sort((a,b)=>time(a.at)-time(b.at)));
 const {byBusiness,pending,unlinked}=history(biz,logs,api,manual);
 for(const b of biz){
   const lock=[...matches,...reports].find(m=>m.business_id===b.id&&stopStatuses.includes(m.status));
   b.finding=lock?{kind:lock.status==='הוקפא'?'hold':/נסגר|הושלמה/.test(lock.status)?'closed':'no',source:'סטטוס בהתאמה',excerpt:lock.status,at:lock.status_changed_at}:findings.get(b.id);
   b.locked=['no','closed','hold'].includes(b.finding?.kind);
   b.history=byBusiness.get(b.id);b.count=b.history.filter(h=>h.success).length;
 }
 const blocked=cards.some(c=>c.whatsapp_opt_out_at&&time(c.whatsapp_opt_out_at)>=time(c.whatsapp_opt_in_at));
 return {biz,card,blocked,unknown,pending,unlinked,unresolved,matchCount:checked.length};
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const when=t=>time(t)?new Date(t).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem',day:'2-digit',month:'2-digit',year:'numeric'}):'ללא תאריך';
const stamp=t=>time(t)?when(t)+' · '+new Date(t).toLocaleTimeString('he-IL',{timeZone:'Asia/Jerusalem',hour:'2-digit',minute:'2-digit'}):when(t);
const title=b=>[b.internal_name||b.safe||'עסק',b.business_number].filter(Boolean).join(' · ');
function previous(h){
 return '<details><summary>'+esc([h.state,h.channel,stamp(h.at)].filter(Boolean).join(' · '))+'</summary><div class="br-text">'+esc(h.text||'ללא טקסט')+'</div></details>';
}
function evidence(b){
 const label=b.kind==='sent'?'חומר נשלח · '+when(b.sent):b.kind==='confirmed'?'העברה שאישרת ידנית':b.kind==='narrative'?(b.review?'תיעוד סותר · נדרשת בדיקה':'העברה לפי תיעוד כתוב'):'נמצא אזכור ללא אישור העברה';
 const sources=[...new Set(b.evidence.map(x=>x.source))];
 return '<div class="'+(b.review?'br-new':'br-evidence')+'">'+esc(label)+'</div>'+
   '<details><summary>מקור · '+esc(sources.slice(0,2).join(' · '))+(sources.length>2?' ועוד '+(sources.length-2):'')+'</summary>'+
   b.evidence.map(x=>'<div class="br-text"><b>'+esc(x.source)+(x.at?' · '+when(x.at):'')+'</b>'+ (x.text?'<br>'+esc(x.text):'')+'</div>').join('')+'</details>';
}
function line(b,i){
 const f=b.finding;
 const count=b.count?'פניות שנשלחו · '+b.count:b.history.length?'טרם התקבל אישור שליחה':'טרם תועדה פנייה';
 return '<article class="'+(b.locked?'br-stop':'')+'">'+
 '<label>'+(b.locked||b.review?'':'<input type="checkbox" data-i="'+i+'">')+'<strong>'+esc(title(b))+'</strong></label>'+
 (b.matchRows||[]).map(m=>matchLink(m,m.direct?'פתח התאמה':'פתח התאמה מהדוח')).join('')+
 evidence(b)+
 (f?'<details><summary class="br-state">'+statusLabels[f.kind]+' · '+esc(f.source)+(f.at?' · '+when(f.at):'')+'</summary><div class="br-text">'+esc(f.excerpt)+'</div></details>':'')+
 '<b class="'+(b.count?'br-ok':'br-new')+'">'+count+'</b>'+b.history.map(previous).join('')+
 (b.locked?'':b.review?'<button type="button" data-verify="'+i+'">אישור שהעברתי את העסק</button>':'<input type="text" aria-label="תיאור להודעה '+esc(title(b))+'" data-desc="'+i+'" maxlength="75" placeholder="שם העסק להודעה" value="'+esc(publicLabel(b))+'">')+'</article>';
}
async function save(row){
 const {data,error}=await root.supabaseClient.from(journal).insert(row).select('id').single();
 if(error||data?.id!==row.id)throw Error('שמירת המעקב לא אומתה. ההודעה לא נשלחה. יש לרענן לפני ניסיון נוסף.');
}
async function decide(id,decision){
 const {data,error}=await root.supabaseClient.from(journal).update({decision}).eq('id',id).is('decision',null).select('id,decision').single();
 if(error||data?.decision!==decision){
   const current=await root.supabaseClient.from(journal).select('decision').eq('id',id).maybeSingle();
   if(current.error||current.data?.decision!==decision)throw Error('לא ניתן לאמת את העדכון בכרטיס. יש לרענן ולבדוק את ההיסטוריה לפני ניסיון נוסף.');
 }
}
async function open(buyer,done,preselected=[]){
 let wanted=new Set(preselected.map(p=>p.id));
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
     const {card,biz,pending,unlinked,unknown,unresolved,matchCount}=data;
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
     const verified=biz.filter(b=>!b.review).length;
     const lines=biz.map((b,i)=>(b.review&&i===verified?'<h3>התאמות ואזכורים לבדיקה · '+(biz.length-verified)+'</h3>':'')+line(b,i)).join('');
     box.innerHTML='<div class="br-total">התאמות שנבדקו · '+matchCount+' &nbsp; | &nbsp; עסקים מכל המקורות · '+biz.length+'</div>'+heads+
       (unresolved.length?'<details class="br-warning"><summary>תיעוד העברה ללא זיהוי ודאי של העסק ('+unresolved.length+')</summary>'+unresolved.map(x=>previous({state:x.source,at:x.at,text:x.text})).join('')+'</details>':'')+
       (unknown.length?'<details class="br-warning"><summary>תגובות בלי שיוך ודאי לעסק · לבדיקה ('+unknown.length+')</summary>'+unknown.map(x=>previous({state:x.source,at:x.at,text:x.text})).join('')+'</details>':'')+
       (unlinked.length?'<details><summary>הודעות וואטסאפ קודמות ללא שיוך ודאי למעקב ('+unlinked.length+')</summary>'+unlinked.map(previous).join('')+'</details>':'')+
       (biz.length?'<div class="br-grid"><section><h3>עסקים שהועברו · '+verified+'</h3><div class="br-list">'+lines+'</div></section>'+
       '<section><h3><label for="br-msg">הודעה לקונה</label></h3><p class="br-privacy">ההודעה כוללת שמות עסקים. אם שלחת רק תקציר אנונימי, אפשר להחליף את השמות בתיאורים לפני השליחה.</p><button type="button" data-anon>החלף בתיאורים אנונימיים</button><div data-count></div><textarea id="br-msg" rows="8" maxlength="1600" dir="auto" placeholder="סמן עסק כדי להכין הודעה"></textarea>'+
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
     for(const btn of box.querySelectorAll('[data-verify]'))btn.onclick=async()=>{
       if(busy)return;
       const b=biz[Number(btn.dataset.verify)];
       if(!b?.review||b.locked||!root.confirm('לאשר שהעברת את '+title(b)+' לקונה '+card.full_name+'? האישור יישמר בכרטיס. לא תישלח הודעה.'+(dirty?' העריכה הנוכחית תוחלף.':'')))return;
       lock(true);
       try{
         const author=W.profile?.()?.id;
         const keep=picks().map(p=>p.id);
         if(!author||!(b.business_number||b.internal_name))throw Error();
         const note_text='מעקבי קונים · אישרתי שהעברתי לקונה את העסק '+(b.business_number||b.internal_name);
         const result=await root.supabaseClient.from('record_notes').insert({table_name:'leads',record_id:card.id,author_id:author,note_text}).select('id,record_id').single();
         if(result.error||result.data?.record_id!==card.id)throw Error();
         wanted=new Set([...keep,b.id]);changed=true;await refresh('האישור נשמר בכרטיס והעסק סומן להודעה.');
       }catch{info.textContent='שמירת האישור לא אומתה. יש לרענן את הכרטיס.'}finally{lock(false)}
     };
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
       const hint=!list.length?'סמן עסק אחד או יותר.':missing?'יש למלא שם או תיאור לכל עסק שסומן.':duplicate?'יש להבדיל בין תיאורי העסקים.':
        pendingChoice?'לפני פנייה נוספת יש לאשר אם הטיוטה הקודמת נשלחה.':
        !msg.value.trim()?'יש להקליד הודעה.':msg.value.length>1600?'יש לקצר את ההודעה.':'';
       el('[data-count]').textContent='נבחרו '+list.length+' · '+msg.value.length+' מתוך 1600 תווים';
       el('.br-hint').textContent=hint||(st?.record?.language==='en'?'ההודעה תתורגם לאנגלית.':'אפשר לערוך את הנוסח כאן לפני השליחה.');
       personal.disabled=!!(hint||reason);api.disabled=personal.disabled||!!apiNote;
       el('[data-anon]').disabled=el('[data-reset]').disabled=!list.length;msg.disabled=!list.length;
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
     el('[data-anon]').onclick=()=>{
       if(dirty&&!root.confirm('להחליף את הנוסח שערכת?'))return;
       for(const c of box.querySelectorAll('[data-i]:checked'))el('[data-desc="'+c.dataset.i+'"]').value=biz[c.dataset.i].safe||'';
       update(true);
     };
     if(wanted.size){
       for(const input of box.querySelectorAll('[data-i]'))input.checked=wanted.has(biz[input.dataset.i].id);
       const missing=biz.findIndex(b=>wanted.has(b.id)&&(b.review||b.locked));
       if(missing!==-1||picks().length!==wanted.size){
         info.textContent='חלק מהעסקים לא סומנו. יש לבדוק את התיעוד ולאשר העברה קודמת רק אם בוצעה.';
         box.querySelector('[data-verify="'+missing+'"]')?.scrollIntoView({block:'center'});
       }
       wanted.clear();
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
         if(list.some(p=>{const b=biz.find(x=>x.id===p.id);return b.internal_name&&norm(text).includes(norm(b.internal_name))})&&
           !root.confirm('ההודעה לקונה '+card.full_name+' כוללת שמות עסקים. לוודא שמותר לחשוף אותם ולהמשיך?\n\n'+text))return;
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
             return !b||b.locked||b.review||b.kind!==old.kind||b.internal_name!==old.internal_name||JSON.stringify(b.history)!==JSON.stringify(old.history)||JSON.stringify(b.finding)!==JSON.stringify(old.finding);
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
const api={bindList,selected,quickItems,readMatches,indexMatches,matchList,intent,analyse,history,combine,draft,discover,deliverySignal,snapshotEvents,load,transfers,open};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.BSDBuyerReview=api;
})(typeof window==='undefined'?globalThis:window);
