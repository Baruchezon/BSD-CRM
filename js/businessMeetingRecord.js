// Only mounted by businesses.html, inside the existing meetings tab.
(function(root){
'use strict';
const report=root.BizMeetingReport;
const db=()=>root.supabaseClient;
const bucket=()=>db().storage.from('business-meeting-audio');
const table='business_meeting_records';
const path=(r,n)=>r.id+'/'+String(n).padStart(3,'0')+'.'+r.ext;
const clock=n=>[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':');
const date=r=>new Date(r.started_at).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'});
function el(tag,str,cls){
 const t=document.createElement(tag);if(str)t.textContent=str;if(cls)t.className=cls;return t;
}
function btn(label,fn,cls=''){
 const b=el('button',label,cls);b.type='button';
 b.onclick=async()=>{b.disabled=true;try{await fn(b)}catch(e){alert(e.message||'הפעולה לא הושלמה')}finally{b.disabled=false}};
 return b;
}
function popup(title){
 const panel=el('div',null,'bm bmPanel');panel.dir='rtl';panel.setAttribute('role','dialog');
 panel.setAttribute('aria-label',title);panel.tabIndex=-1;
 const body=el('div',null,'bmBody'),bar=el('div',null,'bmBar');
 const close=()=>{panel.remove();panel.cleanup?.()};
 bar.append(el('strong',title),btn('סגירה',close));
 panel.append(bar,body);document.body.append(panel);panel.focus();
 return {panel,bar,body,close};
}
function style(){
 if(document.getElementById('bmCss'))return;
 const s=el('style');s.id='bmCss';s.textContent=`
 .bm{direction:rtl;text-align:right;font:18px/1.5 Arial,sans-serif;color:#172e43;overflow-wrap:anywhere}
 .bmPanel{position:fixed;inset:0;z-index:1000005;background:#f3f6f8;display:flex;flex-direction:column;overflow:auto}
 .bm .bmBody{width:min(100%,960px);box-sizing:border-box;margin:0 auto;padding:16px 14px 80px}
 .bm .bmBar,.bm .bmActions{display:flex;flex-wrap:wrap;align-items:center;gap:9px}
 .bm .bmBar{position:sticky;top:0;z-index:2;background:#10263b;color:white;padding:12px;justify-content:space-between}
 .bm .bmBlock{border:1px solid #cad5df;border-radius:15px;padding:15px;background:white;margin:9px 0;color:#162e44}
 .bm button,.bm select,#bmStart{font:700 18px Arial,sans-serif;min-height:49px;padding:10px 15px;border:1px solid #9bacba;background:white;border-radius:10px;color:#152e47;cursor:pointer;max-width:100%;white-space:normal}
 .bm button.gold,#bmStart{background:#f8d78c;color:#172539;border-color:#c89e4b}
 .bm button.stop{background:#ab2036;color:white;border-color:#ab2036}
 .bm button:disabled{opacity:.6;cursor:wait}
 .bm .bmGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,285px),1fr));gap:10px}
 .bm .bmGrid label{display:block;background:white;padding:12px;border:1px solid #ced9de;border-radius:12px;color:#172d40;font-weight:bold}
 .bm textarea{display:block;box-sizing:border-box;width:100%;border:1px solid #93a5b4;color:#10263b;background:white;border-radius:9px;padding:9px;font:18px Arial;margin-top:6px;min-height:55px;resize:vertical}
 .bm .bmKnown{font-weight:400;color:#4a5d6e;white-space:pre-wrap}
 .bm .bmValue{white-space:pre-wrap;padding:9px 0;border-bottom:1px solid #d9e1e7}
 .bm .bmHead{font-size:21px;color:#123454;font-weight:bold;padding:6px 0}
 .bm .bmBody p{margin:10px 0}.bm audio{display:block;width:100%;margin:16px 0}
 .bm meter{width:100%;height:24px}.bm .warn{color:#98243a;font-weight:bold}
 .bm .bmDot{font-weight:bold;font-size:20px;font-variant-numeric:tabular-nums}
 .bm .bmSticky{position:sticky;top:0;background:#fff7e3;padding:9px;z-index:1}
 `;document.head.append(s);
}
async function invoke(body){
 const res=await db().functions.invoke('business-meeting-record',{body});
 if(res.error||!res.data?.ok)throw Error('השרת לא אישר את הפעולה. בדוק את החיבור ואת הרשאת ההקלטה ונסה שוב.');
 return res.data;
}
function apiRow(r){return {action:'finish',business_id:r.business_id,id:r.id,parts:r.parts,seconds:r.seconds,manual:r.manual||[]}}
function kind(){
 return ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(t=>root.MediaRecorder?.isTypeSupported(t));
}
// Each 4 minute part is an independent media file. Start the next encoder before stopping the old one.
function capture(stream,mime,store,end,fail){
 let n=0,current,timer,closed=false;
 function create(){
  const i=n++,rec=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:64000});
  let seq=0;
  rec.ondataavailable=e=>{if(e.data?.size)store(i,seq++,e.data)};
  rec.onstop=()=>{end(i,seq);if(!closed&&current===rec)fail()};
  rec.onerror=()=>fail();
  rec.start(5000);return rec;
 }
 function roll(){
  if(closed)return;
  if(n>=999){fail();return}
  try{const prev=current;current=create();prev.stop();timer=setTimeout(roll,240000)}
  catch{fail()}
 }
 current=create();timer=setTimeout(roll,240000);
 return ()=>{if(closed)return n;closed=true;clearTimeout(timer);if(current.state!=='inactive')current.stop();return n};
}
// Pending audio is scoped to the signed in operator. Remove each local part only after server acknowledgement.
let opening;
function localDb(){
 if(!opening)opening=new Promise((resolve,reject)=>{
  const req=indexedDB.open('bsdBusinessVoice1',1);
  req.onupgradeneeded=()=>{req.result.createObjectStore('sessions');req.result.createObjectStore('chunks')};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
 return opening;
}
async function local(store,method,...args){
 const database=await localDb();
 return new Promise((resolve,reject)=>{
  const tx=database.transaction(store,method.startsWith('get')?'readonly':'readwrite');
  const req=tx.objectStore(store)[method](...args);
  tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
 });
}
const save=r=>local('sessions','put',structuredClone(r),r.id);
const range=(id,i)=>IDBKeyRange.bound([id,i,0],[id,i,Number.MAX_SAFE_INTEGER]);
const pending=new Map();
async function upload(r,i,items){
 const key=path(r,i);
 if(pending.has(key))return pending.get(key);
 const job=(async()=>{
  const blobs=items||await local('chunks','getAll',range(r.id,i));
  if(!blobs.length)return;
  const body=new Blob(blobs,{type:r.mime});
  const {error}=await bucket().upload(key,body,{contentType:r.mime.split(';')[0],upsert:false});
  if(error){
   const {data}=await bucket().list(r.id,{search:key.split('/')[1]});
   if(!data?.some(x=>x.name===key.split('/')[1]&&Number(x.metadata?.size)===body.size))throw Error('העלאת ההקלטה טרם הושלמה');
  }
  await local('chunks','delete',range(r.id,i));
 })();
 pending.set(key,job);
 try{await job}finally{pending.delete(key)}
}
async function finish(r){
 for(let i=0;i<r.parts;i++)await upload(r,i);
 await invoke(apiRow(r));
 await local('sessions','delete',r.id);
}
function download(url,name){
 const a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
}
async function listen(r,name){
 const {panel,body}=popup('הקלטת הפגישה · '+name);
 const audio=el('audio'),msg=el('p'),nav=el('div',null,'bmActions');
 audio.controls=true;audio.preload='auto';
 let i=0,url,serial=0;
 async function play(index,autoplay=true){
  const token=++serial;
  msg.textContent='טוען הקלטה…';
  const {data,error}=await bucket().download(path(r,index));
  if(!panel.isConnected||token!==serial)return;
  if(error){msg.textContent='טעינת ההקלטה נכשלה. אפשר לנסות שוב.';return}
  audio.pause();if(url)URL.revokeObjectURL(url);
  url=URL.createObjectURL(data);audio.src=url;i=index;
  msg.textContent='חלק '+(i+1)+' מתוך '+r.parts+' · הניגון ממשיך אוטומטית';
  nav.replaceChildren();
  if(i>0)nav.append(btn('הקודם',()=>play(i-1)));
  if(i+1<r.parts)nav.append(btn('הבא',()=>play(i+1)));
  nav.append(btn('הורדת חלק זה',()=>download(url,'BSD_'+r.id+'_'+(i+1)+'.'+r.ext)));
  if(autoplay)await audio.play().catch(()=>{msg.textContent+=' · לחץ על ניגון'});
 }
 panel.cleanup=()=>{audio.pause();audio.removeAttribute('src');if(url)URL.revokeObjectURL(url)};
 audio.onended=()=>{if(i+1<r.parts)play(i+1)};
 body.append(msg,audio,nav);nav.append(btn('טעינה מחדש',()=>play(0)));
 await play(0);
}
function preview(r,biz){
 const name=biz.legal_name||biz.internal_name||'עסק';
 const {body,panel,bar}=popup('סיכום פגישה · '+date(r));
 const actions=el('div',null,'bmActions');
 let url,rendering;
 const ready=async()=>{
  if(!rendering)rendering=report.pdf(r.result,name,date(r)).then(file=>url=URL.createObjectURL(file)).catch(()=>{rendering=null;throw Error('טעינת רכיב PDF נכשלה. בדוק את החיבור ונסה שוב.')});
  return rendering;
 };
 actions.append(btn('הורדת PDF',async()=>download(await ready(),'BSD סיכום פגישה '+date(r)+'.pdf'),'gold'),
 btn('פתיחת PDF',async()=>{const tab=root.open('about:blank','_blank');try{
    const src=await ready();
    if(tab){tab.opener=null;tab.location.replace(src)}
    else download(src,'BSD סיכום פגישה '+date(r)+'.pdf');
   }catch(e){tab?.close();throw e}}));
 bar.insertBefore(actions,bar.lastChild);
 panel.cleanup=()=>{if(url)setTimeout(()=>URL.revokeObjectURL(url),60000)};
 body.append(el('strong',name),el('p','יש לבדוק את הנוסח והמספרים לפני העברה ללקוח. ההקלטה והתמלול אינם מצורפים למסמך.'));
 for(const [label,value] of report.sections(r.result)){
  const box=el('div',null,'bmBlock');box.append(el('div',label,'bmHead'));
  if(Array.isArray(value)){
   for(const f of value){const row=el('div',null,'bmValue');row.append(el('strong',f.label+' · '),document.createTextNode(f.value));box.append(row)}
  }else box.append(el('div',value,'bmValue'));
  body.append(box);
 }
 const printGuide=btn('הדפסת דף הפגישה המלא',()=>{
  const doc=document.implementation.createHTMLDocument('דף פגישה');
  doc.documentElement.dir='rtl';doc.documentElement.lang='he';
  const css=el('style');css.textContent='@page{size:A4;margin:16mm}body{font:14pt/1.45 Arial;color:#172e43}h1{border-bottom:3px solid #b8954d;padding-bottom:8px}p{white-space:pre-wrap}section{break-inside:avoid;border-bottom:1px solid #ccd5dc;padding:7px 0}strong{display:block}h2{break-after:avoid}';
  doc.head.append(css);
  doc.body.append(el('h1','BSD · דף פגישה · '+name),el('p',date(r)+' · לשימוש פנימי'));
  for(const label of new Set([...r.labels,...r.result.fields.map(f=>f.label)])){
   const row=el('section'),answer=r.result.fields.filter(f=>f.label===label).map(f=>f.value).join(' · ');
   row.append(el('strong',label),el('div',answer||'להשלמה'));doc.body.append(row);
  }
  for(const [title,v] of report.sections(r.result))if(typeof v==='string')doc.body.append(el('h2',title),el('p',v));
  root.BSDMeetingSheet.openHtml('<!DOCTYPE html>'+doc.documentElement.outerHTML);
 });
 body.append(printGuide);
 const missing=r.labels.filter(label=>!r.result.fields.some(f=>f.label===label));
 if(missing.length){const details=el('details',null,'bmBlock');details.append(el('summary','שדות ללא תשובה בפגישה · לשימוש פנימי'),el('p',missing.join(' · ')));body.append(details)}
}
// Use the same sources as the existing preparation sheet, keeping prior figures out of the client report.
async function loadGuide(biz,meetings){
 const soft=async q=>{try{return (await q)?.data}catch{return null}};
 const leadId=biz.seller_id,phone=String(biz.owner_phone||'').replace(/\D/g,'').replace(/^972/,'').replace(/^0/,'');
 const filters=leadId?['lead_id.eq.'+leadId]:[];
 if(/^\d{8,9}$/.test(phone))filters.push('caller_phone9.eq.'+phone,'destination_e164.ilike.%'+phone+'%');
 const [card,lead,calls]=await Promise.all([
  soft(db().from('businesses').select('*').eq('id',biz.id).maybeSingle()),
  leadId?soft(db().from('leads').select('id,full_name,notes,meeting_summary,intake_conversation_summary,sale_reason,asking_price').eq('id',leadId).maybeSingle()):null,
  filters.length?soft(db().from('phone_calls').select('started_at,ai_gist,ai_body').eq('is_test',false).or(filters.join(',')).order('started_at',{ascending:false}).limit(6)):null
 ]);
 const business=card||biz;
 const sheet=root.BSDMeetingSheet.buildMeetingSheet({business,lead,calls:calls||[],meetings:[...meetings].reverse()});
 return report.guide(business,sheet);
}
let busy=false;
async function start(biz,profile,refresh){
 style();
 if(busy)throw Error('חלון הקלטה כבר פתוח');
 const mime=kind();
 if(!mime||!navigator.mediaDevices?.getUserMedia)throw Error('הקלטה אינה זמינה בדפדפן הזה. פתח את הכרטיס ב Chrome.');
 busy=true;
 const {body,bar,panel,close}=popup(biz.internal_name||'פגישה עם בעל העסק');
 panel.cleanup=()=>{busy=false};
 const msg=el('p','טוען את דף הפגישה…'),form=el('div',null,'bmGrid');
 body.append(msg);
 let fields;
 try{fields=await loadGuide(biz,refresh.meetings||[])}catch(e){close();throw e}
 if(!panel.isConnected)return;
 const inputs=fields.map(f=>{
  const label=el('label',f.label),input=el('textarea');input.rows=1;input.placeholder='השלמה ידנית';
  if(f.value)label.append(el('div','מהכרטיס · '+f.value,'bmKnown'));
  label.append(input);form.append(label);
  return {label:f.label,input};
 });
 const manual=()=>inputs.map(x=>({label:x.label,value:x.input.value.trim()})).filter(f=>f.value);
 const select=el('select'),meter=el('meter'),info=el('p'),warning=el('div',null,'warn');
 select.setAttribute('aria-label','מיקרופון');meter.max=1;meter.value=0;meter.setAttribute('aria-label','עוצמת קול');
 const choices=el('div',null,'bmActions'),status=el('div',null,'bmDot');
 const check=btn('בדיקת מיקרופון',async()=>{await connect();info.textContent='דבר ובדוק שמד העוצמה מגיב. '+source()});
 const go=btn('התחלת הקלטה',begin,'gold');
 choices.append(select,check,go);
 msg.textContent='ההקלטה תישמר בכרטיס ותעובד לתמלול ולסיכום. יש לקבל את הסכמת המשתתפים. בעת ההקלטה השאר את המסך פתוח.';
 body.append(choices,info,meter,warning,el('p','הדף מנחה את השיחה. אפשר להוסיף תשובות ידנית, וגם מידע נוסף מהשיחה ייכלל בסיכום.'),form);
 let stream,ctx,tick,lock,session,stopping=false,stopCapture,started=0;
 let writes=Promise.resolve(),memory=new Map(),done=new Set(),uploads=[],localProblem=false;
 const source=()=>'מקור הקול · '+(stream?.getAudioTracks()[0]?.label||'ברירת המחדל של המכשיר');
 function list(devices){
  const prev=select.value;
  select.replaceChildren(new Option('ברירת מחדל של המכשיר',''));
  for(const d of devices)if(d.kind==='audioinput'&&d.deviceId&&d.label)select.add(new Option(d.label,d.deviceId));
  if(Array.from(select.options).some(o=>o.value===prev))select.value=prev;
 }
 navigator.mediaDevices.enumerateDevices().then(list).catch(()=>{});
 function release(){
  clearInterval(tick);stream?.getTracks().forEach(t=>t.stop());stream=null;
  ctx?.close().catch(()=>{});ctx=null;lock?.release().catch(()=>{});meter.value=0;
 }
 function guard(e){e.preventDefault();e.returnValue=''}
 panel.cleanup=()=>{release();busy=false;root.removeEventListener('beforeunload',guard)};
 select.onchange=()=>{release();info.textContent='לחץ על בדיקת מיקרופון לאימות המקור'};
 async function connect(){
  release();
  const deviceId=select.value;
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:deviceId?{deviceId:{exact:deviceId}}:true});
   if(!panel.isConnected){release();return}
   const track=stream.getAudioTracks()[0];
   track.onended=()=>{if(session&&!stopping)stop(true)};
   track.onmute=()=>{warning.textContent='המיקרופון הושתק במכשיר. בדוק שנקלט קול.'};
   track.onunmute=()=>{warning.textContent=''};
   info.textContent=source();
   navigator.mediaDevices.enumerateDevices().then(list).catch(()=>{});
   try{
    ctx=new AudioContext();const analyzer=ctx.createAnalyser();ctx.createMediaStreamSource(stream).connect(analyzer);
    const buf=new Uint8Array(analyzer.fftSize);
    let last=Date.now();
    tick=setInterval(()=>{
     analyzer.getByteTimeDomainData(buf);
     let peak=0;for(const b of buf)peak=Math.max(peak,Math.abs(b-128));
     meter.value=Math.min(1,peak/60);
     if(peak>2)last=Date.now();
     if(session)status.textContent='● מקליט  '+clock(elapsed());
     if(Date.now()-last>10000&&!warning.textContent)warning.textContent='לא מזוהה קול. בדוק את המיקרופון.';
     if(peak>2&&warning.textContent.startsWith('לא מזוהה'))warning.textContent='';
    },250);
   }catch{meter.hidden=true;tick=setInterval(()=>{if(session)status.textContent='● מקליט  '+clock(elapsed())},500)}
  }catch{throw Error('לא התקבלה גישה למיקרופון. בדוק הרשאות ובחר מקור קול זמין.')}
 }
 function elapsed(){return Math.max(0,Math.round((Date.now()-started)/1000))}
 function cache(job){
  writes=writes.then(job).catch(()=>{localProblem=true;warning.textContent='השמירה הזמנית במכשיר נכשלה. השאר את החלון פתוח עד אישור ההעלאה.'});
 }
 function chunk(i,j,blob){
  if(!memory.has(i))memory.set(i,[]);
  memory.get(i).push(blob);
  session.parts=i+1;session.seconds=elapsed();session.manual=manual();
  const snapshot=structuredClone(session);
  cache(async()=>{await local('chunks','put',blob,[session.id,i,j]);await save(snapshot)});
 }
 function end(i,num){
  if(num){
   uploads.push(writes.then(async()=>{
    await upload(session,i,memory.get(i));memory.delete(i);
   }).catch(()=>{warning.textContent='העלאה ממתינה לחיבור. אל תסגור את הדף.'}));
  }
  done.add(i);
 }
 async function begin(){
  const closeBtn=bar.lastChild;
  closeBtn.disabled=true;check.disabled=true;select.disabled=true;
  try{
   await localDb();
   if(!stream?.active)await connect();
   if(!stream?.active)throw Error('המיקרופון אינו פעיל');
   const result=await invoke({action:'start',business_id:biz.id,ext:mime.split('/')[1].split(';')[0],labels:fields.map(f=>f.label)});
   started=Date.now();
   session={id:result.id,owner_id:profile.id,business_id:biz.id,mime,ext:mime.split('/')[1].split(';')[0],parts:0,seconds:0,started_at:new Date().toISOString()};
   await save(session);
   stopCapture=capture(stream,mime,chunk,end,()=>stop(true));
   root.addEventListener('beforeunload',guard);
   if(navigator.wakeLock)navigator.wakeLock.request('screen').then(w=>{if(stopping)w.release();else lock=w}).catch(()=>{});
   bar.replaceChildren(status,btn('סיום הקלטה וסיכום',()=>stop(false),'stop'));
   choices.remove();status.textContent='● מקליט';info.textContent=source();
   msg.textContent='הקלטה פעילה · '+(biz.internal_name||'עסק')+' · השאר את המסך פתוח';
  }catch(e){
   session=null;release();closeBtn.disabled=check.disabled=select.disabled=false;throw e;
  }
 }
 async function stop(interrupted){
  if(stopping||!stopCapture)return;
  stopping=true;status.textContent='שומר הקלטה…';bar.replaceChildren(status);
  const total=stopCapture();session.seconds=elapsed();
  for(const item of inputs)item.input.disabled=true;
  const deadline=Date.now()+12000;
  while(done.size<total&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,80));
  if(done.size<total)interrupted=true;
  release();await writes;await Promise.all(uploads);
  if(!session.parts){
   await local('sessions','delete',session.id).catch(()=>{});
   bar.replaceChildren(el('strong','לא נקלט שמע'),btn('סגירה',close));return;
  }
  session.manual=manual();
  session.interrupted=interrupted;
  try{await save(session)}catch{localProblem=true}
  async function complete(){
   try{
    status.textContent='שומר הקלטה ומפעיל תמלול…';
    for(const [i,items] of memory){await upload(session,i,items);memory.delete(i)}
    await finish(session);
    close();refresh();
    if(interrupted)alert('ההקלטה נקטעה. החלקים שנקלטו נשלחו לעיבוד. יש לעבור על הסיכום.');
   }catch{
    status.textContent='שמירת ההקלטה טרם אושרה. השאר את החלון פתוח.';
    bar.replaceChildren(status,btn('ניסיון חוזר',complete,'gold'));
    if(!localProblem)bar.append(btn('חזרה לכרטיס',close));
   }
  }
  await complete();
 }
}
async function mount(host,biz,profile,meetings,reload){
 style();
 host.className='bm';
 const refresh=()=>{if(host.isConnected)reload()};
 refresh.meetings=meetings;
 const record=document.getElementById('bmStart');
 if(record)record.disabled=false;
 if(record)record.onclick=()=>start(biz,profile,refresh).catch(e=>alert(e.message));
 const {data,error}=await db().from(table).select('id,started_at,state,seconds,parts,ext,issue,result,meeting_id,labels,business_id,updated_at,owner_id')
 .eq('business_id',biz.id).order('started_at',{ascending:false});
 if(!host.isConnected)return [];
 const localRows=await local('sessions','getAll').catch(()=>[]);
 const staged=localRows.filter(s=>s.business_id===biz.id&&s.owner_id===profile.id&&s.parts);
 const list=el('div');
 if(error)list.append(el('p','לא ניתן להציג כעת את ההקלטות השמורות','warn'));
 let polling=false;
 for(const r of data||[]){
  const saved=staged.find(x=>x.id===r.id);
  if(r.state==='recording'&&(!saved||busy))continue;
  if(saved&&r.state!=='recording')local('sessions','delete',saved.id).catch(()=>{});
  const box=el('div',null,'bmBlock'),actions=el('div',null,'bmActions');
  box.append(el('div','פגישה · '+date(r)+' · '+clock(r.seconds||saved?.seconds||0),'bmHead'));
  if(r.state==='ready'){
   box.append(el('p',r.result.summary.slice(0,210)+(r.result.summary.length>210?'…':'')));
   actions.append(btn('סיכום פגישה PDF',()=>preview(r,biz),'gold'));
  }else if(r.state==='recording'){
   box.append(el('p','נמצאה הקלטה במכשיר שלא הושלמה. ייתכן שחלק מהשיחה חסר.'));
   actions.append(btn('שמירה ועיבוד מהגיבוי',async()=>{await finish(saved);refresh()}));
  }else if(r.state==='processing'&&Date.now()-Date.parse(r.updated_at)<160000){
   polling=true;box.append(el('p','ההקלטה נשמרה · התמלול והסיכום בהכנה'));
  }else{
   box.append(el('p',r.issue||'העיבוד נעצר. ההקלטה שמורה.','warn'));
   if(profile.can_record!==false)actions.append(btn('חידוש עיבוד',async()=>{await invoke(apiRow(r));refresh()}));
  }
  if(r.parts)actions.append(btn('השמעת ההקלטה',()=>listen(r,biz.internal_name||'עסק')));
  box.append(actions);list.append(box);
 }
 host.replaceChildren(list);
 if(polling)setTimeout(()=>{if(list.isConnected)refresh()},9000);
 return (data||[]).map(x=>x.meeting_id).filter(Boolean);
}
root.BizMeetingRecord={mount,start};
})(globalThis);
