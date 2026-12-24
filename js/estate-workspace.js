(()=>{
'use strict';
const E=window.EstateFindings,I=window.EstateIntake;
function el(parent,tag,t='',cls=''){
 const e=document.createElement(tag);e.textContent=t;e.className=cls;if(tag==='button')e.type='button';parent.append(e);return e
}
function button(parent,t,handler,cls='btn'){const b=el(parent,'button',t,cls);b.onclick=handler;return b}
function link(parent,t,url){
 if(!/^https:\/\/[^\s]+$/i.test(url||''))return el(parent,'small',t,'mx-sub');
 const a=el(parent,'a',t);a.href=url;a.rel='noopener noreferrer';a.target='_blank';return a
}
function more(p,title){const v=el(p,'details');el(v,'summary',title);return v}
const fmt=n=>Number(n).toLocaleString('he-IL',{maximumFractionDigits:2});
const stamp=t=>t&&Number.isFinite(Date.parse(t))?new Date(t).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Jerusalem'}):'';
const drive=id=>/^[\w-]{10,150}$/.test(id)?'https://drive.google.com/open?id='+id:'';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const tabs={map:'מיקום',data:'נתוני העסקה',status:'סטטוס',plans:'שרטוטים ותוכניות'};
const icons={map:'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM15 9a3 3 0 1 1-6 0a3 3 0 1 1 6 0',data:'M3 4H21V20H3ZM3 10H21M3 15H21M10 4V20',status:'M9 5H4V21H20V5H15M9 3H15V7H9ZM8 14L11 17L16 11',plans:'M3 3H21V21H3ZM3 12H10V3M10 9H15M16 21V13H21'};
let resume;
function bind(c){
 const {asset,sb,root,edit,admin}=c,p=asset.payload,i=p.intake||{},s=asset.authority?.summary||{};
 const space=root.querySelector('#mxSpace'),legacy=root.querySelector('#mxLegacy'),files=root.querySelector('#estateFiles');
 if(!space||!legacy||!files)return;
 const address=[p.street,p.house,p.city].filter(Boolean).join(' ')||asset.title;
 const known=()=>c.latest()?.revision===asset.rev?c.latest():null;
 let sourcePages=[],geo=known(),official=geo?.inspection,documents={docs:[],hits:[],pairs:[]},inventory=[],scanNote='',loaded=false,selected='',inflight=false,loading=0;
 const verified=c.facts.map(x=>x.payload).filter(x=>window.EstateCore.grade(x)==='verified');
 const card=el(space,'section','','mx-card');
 const meta=el(card,'div','','mx-meta');
 el(meta,'b',address,'mx-address');
 el(meta,'span','התחדשות עירונית','mx-tag');el(meta,'span',I.methods[i.method||p.subtype]||I.methods.other);
 if(edit)button(meta,'עריכת קליטה',c.intake,'btn');
 const nav=el(card,'div','','mx-nav'),panels={},buttons={};
 const base=el(card,'div','','mx-overview');
 function overview(){
  base.replaceChildren();
  const source=I.origins[i.origin||p.origin]||'בבדיקה';
  const contact=i.contact||c.agent||(p.origin==='owner'?p.ownerName:p.referrer);
  const summary=el(base,'div','','mx-summary');
  const resolved=E.rows({p,s,geo,official,verified,documents});
  for(const [key,label,value] of [
   ['source','מקור העסקה',[source,contact].filter(Boolean).join(' · ')],
   ['deal','מתווה העסקה',I.kinds[p.deal]],['price','מחיר מבוקש',p.price!==''&&p.price!=null?fmt(p.price)+' '+(p.currency==='ILS'?'₪':p.currency):'טרם נמסר'],
   ['location','זיהוי החלקה',[p.block&&'גוש '+p.block,p.parcel&&'חלקה '+p.parcel].filter(Boolean).join(' · ')] ,
   ['old','דירות קיימות',i.old],
   ['people','דיירים קיימים',i.people],
   ['evacuate','בניינים לפינוי',i.evacuate],
   ['buildings','בניינים בסיום',i.buildings],
   ...['structure','year','oldFloors','plot','buildingFile','permitRef','permitUnits','total'].filter(k=>resolved[k].found.length||i[k]).map(k=>[k,E.tags[k],i[k]])
  ]){
   const r=resolved[key],best=r?.confirmed||r?.found[0]||r?.submitted[0];
   const v=el(summary,'div');el(v,'small',label);el(v,'b',value||best?.value||(geo?.recheck?'נדרש אימות נוסף':'להשלמה בחקר'));
   let origin='מידע שהתקבל';
   if(key==='location')origin=p.located?.block||p.located?.parcel||(!i.block&&s.block?'מסמכי הוועדה':'מידע שהתקבל');
   if(r&&!i[key])origin=best?.source||'לבדיקה';
   if(!value&&best)link(v,(r.conflict?'פער לבדיקה · ':best.confirmed?'':'טעון אימות · ')+origin,best.url);
   if(value&&value!=='טרם נמסר')el(v,'small',r?.conflict?'פער לבדיקה · '+origin:'('+origin+')',r?.conflict?'mx-alert':'mx-sub')
  }
  const notes=el(base,'div','','mx-notes');
  for(const [label,v] of [['דרישות מיוחדות',p.terms],['מצב קיים',i.existing||s.building],['עבודות נדרשות',i.work]]){
   if(!v)continue;const n=el(notes,'div');el(n,'b',label);el(n,'span',v);
   el(n,'small',v===s.building?'(תיק בניין · הוועדה המקומית)':'(מידע שהתקבל)','mx-sub')
  }
 }
 const controls=el(card,'div','','mx-bottom');
 button(controls,'פרטים מלאים ופעולות',()=>{legacy.hidden=!legacy.hidden;if(!legacy.hidden)legacy.scrollIntoView({block:'start'})});
 button(controls,'תחשיב התחדשות',()=>{
  const t=root.querySelector('[data-renewal-table]');if(!t)return;
  legacy.hidden=false;t.open=true;t.scrollIntoView({block:'start'})
 });
 button(controls,'חזרה לנכסים',()=>c.go('asset'));
 const message=el(space,'div','','mx-live');message.setAttribute('role','status');
 for(const [key,label] of Object.entries(tabs)){
  const b=buttons[key]=button(nav,label,()=>activate(key,true),'mx-tab');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',icons[key]);svg.append(path);b.prepend(svg);
  const panel=panels[key]=el(space,'section','','mx-panel');panel.id='mx-'+key;panel.hidden=true;
  b.setAttribute('aria-controls',panel.id);b.setAttribute('aria-expanded','false')
 }
 const data=panels.data,plans=panels.plans,status=panels.status;
 const db=el(data,'div','','mx-meta');el(db,'h2','נתוני העסקה');
 const runBtn=button(db,'חקר',()=>research(false),'primary');
 const details=el(data,'div'),st=el(status,'div'),plansList=el(plans,'div');
 if(!edit){runBtn.disabled=true;el(data,'p','חקר ושמירת ממצאים זמינים לבעלי הרשאת עריכה.')}
 const advanced=more(data,'ממצאי הרשות, מקורות ומסמכים');
 const authorities=root.querySelector('#estateAuthority');
 if(authorities)advanced.append(authorities);
 const qa=root.querySelector('.eq');if(qa)status.append(qa);
 const report=root.querySelector('.er-reports');
 if(report){const box=more(data,'איסוף נוסף ודוחות לפי בחירה');box.append(report)}
 const photos=root.querySelector('.er-photos');if(photos)plans.append(photos);
 plans.append(files);
 function map(){
  if(panels.map.childNodes.length)return;
  const a=panels.map;el(a,'h2',address);
  const q=encodeURIComponent(address+', ישראל');
  const f=el(a,'iframe');f.title='מפת הנכס לפי כתובת';f.referrerPolicy='no-referrer';f.loading='lazy';f.src='https://maps.google.com/maps?q='+q+'&hl=he&z=18&output=embed';
  link(a,'פתיחה במפות גוגל','https://www.google.com/maps/search/?api=1&query='+q);
  link(a,'איתור גוש וחלקה באתר מפ״י','https://www.gov.il/apps/mapi/parcel_address/parcel_address.html');
  el(a,'p','הסימון לפי כתובת. לזיהוי גבולות החלקה יש לבדוק את מפת המדידה.','mx-sub')
 }
 function comparison(){
  const claims=E.rows({p,s,official,geo,documents,verified});details.replaceChildren();
  const differences=Object.values(claims).filter(v=>v.conflict).length;
  el(details,'p',[geo?.date&&'בדיקת מפות '+geo.date,official?.at&&'רשויות '+stamp(official.at),asset.authority?.checked_at&&'מקורות בתיק '+stamp(asset.authority.checked_at),differences?differences+' פערים לבירור':''].filter(Boolean).join(' · ')||'לחצו על חקר כדי לבדוק את נתוני הנכס במקורות הזמינים.','mx-sub');
  if(geo?.recheck||E.current(p)){
   const count=Object.values(claims).filter(v=>v.found.length).length;
   el(details,'strong','ממצאים בעניין '+count+' שדות · '+Object.values(claims).filter(v=>v.found.length&&!v.confirmed&&!v.conflict).length+' ממתינים לאימות');
  }
  if(geo?.reviewNotes?.length)el(details,'p',geo.reviewNotes.join(' · '),'mx-alert');
  if(s.conclusion)el(details,'p',s.conclusion,'mx-alert');
  const local=geo?.municipal||E.current(p)?.municipal;
  if(local){
   el(details,'p','עיריית תל אביב יפו · '+stamp(local.at)+' · '+Object.keys(local.findings).length+' שדות במאגר העירוני','mx-sub');
   if(local.failed?.length)el(details,'p','מקורות שלא השיבו · '+local.failed.join(' · '),'mx-alert');
   if(local.permits?.length){
    const record=more(details,'בקשות והיתרים בכתובת · '+local.permits.length);
    for(const x of local.permits){
     link(el(record,'div'),[x.request&&'בקשה '+x.request,x.id&&'היתר '+x.id,x.status,x.date].filter(Boolean).join(' · '),x.url);
     el(record,'p',[x.kind,x.description].filter(Boolean).join(' · '));
    }
    el(record,'p','רישום בקשה או היתר אינו מעיד על ביצוע בפועל. יש לעיין בהיתר החתום ובתיק הבניין.');
   }
   if(local.plans?.length){
    const d=more(details,'תוכניות במפת העירייה · '+local.plans.length+' · לבדיקת תחולה');
    for(const x of local.plans)link(el(d,'div'),[x.number,x.name,x.status,x.scope].filter(Boolean).join(' · '),x.url);
   }
   if(local.checks?.length){
    const d=more(details,'שכבות שנבדקו במפה העירונית');
    for(const x of local.checks)link(el(d,'div'),x.label+' · '+x.count+' רשומות בנקודה או בכתובת',x.url);
   }
  }
  const table=el(details,'table','','mx-compare'),head=el(el(table,'thead'),'tr'),body=el(table,'tbody');
  for(const h of ['נתון','ממצאי החקר','מידע שהתקבל'])el(head,'th',h).scope='col';
  const extraRows=[];
  for(const r of Object.values(claims)){
   if(!r.received&&!r.submitted.length&&!r.found.length&&!['block','parcel','buildingFile','plot','old','people','evacuate','buildings','total','returns','main','service','oldFloors','year'].includes(r.key))continue;
   const tr=el(body,'tr','',r.conflict?'mx-diff':'');const th=el(tr,'th',r.label);th.scope='row';
   if(!r.received&&!r.submitted.length&&!r.found.length&&['service','returns','evacuate','buildings'].includes(r.key)){tr.hidden=true;extraRows.push(tr)}
   if(r.conflict||r.match)el(th,'small',r.conflict?'פער לבדיקה':'תואם',r.conflict?'mx-alert':'mx-good');
   const found=el(tr,'td'),received=el(tr,'td');
   if(r.received!==''){el(received,'b',String(r.received));el(received,'small','(מידע שהתקבל · קליטה)')}
   for(const [td,list] of [[found,r.found],[received,r.submitted]]){
    for(const h of list.slice(0,5)){
     el(td,'b',h.value);link(td,'('+h.source+')',h.url);if(!h.confirmed)el(td,'small','טעון אימות');
    }
    if(list.length>5){
     const rest=more(td,'עוד '+(list.length-5)+' ממצאים');
     for(const h of list.slice(5)){el(rest,'b',h.value);link(rest,h.source,h.url)}
    }
   }
   if(!found.childNodes.length)el(found,'small',r.key==='people'?'דורש מסמך אכלוס או רשימה עדכנית':r.key==='total'?'נדרש אישור תכנוני':'טרם אומת');
   if(!received.childNodes.length)el(received,'small','טרם נמסר');
  }
  if(extraRows.length)button(details,'הצגת כל השדות',e=>{const show=extraRows[0].hidden;for(const row of extraRows)row.hidden=!show;e.currentTarget.textContent=show?'צמצום הטבלה':'הצגת כל השדות'});
  const savedRegister=E.current(p)?.register;
  if(savedRegister&&!geo?.crossCheck)el(details,'p','ממצאי הארכיון השמורים · '+stamp(savedRegister.at),'mx-sub');
  if(geo?.crossCheck){
    const x=geo.crossCheck,d=more(details,'הצלבה מארכיון גרסאות לעם · '+stamp(x.date));
    for(const t of x.notes)el(d,'p',t);link(d,'מקור הארכיון',x.url);
    for(const c of x.checks||[])link(el(d,'div'),c.label+(c.count!=null?' · '+c.count:''),c.url);
    if(x.issues?.length)el(d,'p','בדיקה חלקית · '+x.issues.join(' · '),'mx-alert');
    for(const v of x.plans||[])link(el(d,'div'),[v.number,v.name,v.status].filter(Boolean).join(' · '),v.url);
    for(const [k,label] of [['history','עסקאות בחלקה'],['nearby','עסקאות בסביבה'],['mapParcel','גובמאפ בחלקה'],['mapNearby','גובמאפ בסביבה']]){
     if(!x[k]?.length)continue;
     const sales=more(d,label+' · '+x[k].length);
     for(const v of x[k])el(sales,'p',[v.date,v.address||v.id,v.nature,v.area&&v.area+' מ״ר',fmt(v.amount)+' ₪',v.share&&fmt(v.share*100)+'%',v.check&&'פער במחיר לבדיקה'].filter(Boolean).join(' · '));
    }
    el(d,'small','נתוני עסקאות מהארכיון טעונים אימות ברשות המסים.');
  }
  const evidence=[['מבנים ותיק בניין',s.building,s.occupancySource,'ועדה מקומית'],['תוכניות חלות',s.planning,s.cityInfo,'דף מידע עירוני'],['זכויות בנייה',s.rights,s.baseRules,'תקנון תוכנית הבסיס'],['מגבלות למימוש',s.statusReason,s.zoningRules,'הוראות התוכנית'],['היתרים',s.permits,s.occupancySource,'תיק בניין'],['שטחים קיימים',s.history,s.approvedDrawing,'גיליון שטחים'],['תנאים לבירור',s.verification,s.zoningRules,'הוראות התוכנית']];
  for(const [title,txt,url,source] of evidence)if(txt){const n=more(details,title+' · '+source);el(n,'p',txt);link(n,'מקור · '+source,url)}
  if(official?.rows?.length){
   const g=more(details,'בדיקות במאגרי הרשויות · '+stamp(official.at));
   for(const x of official.rows){const n=more(g,x.label+' · '+({ok:'נמצאו רשומות',empty:'ללא התאמות',partial:'חלקי',unavailable:'מקור לא זמין'}[x.state]||'לבדיקה'));
    for(const v of x.items||[])el(n,'p',v);link(n,'מקור הבדיקה',x.source)}
  }
  if(geo?.entries?.length){const g=more(details,'תוכניות במפת מינהל התכנון · נדרשת בדיקת תחולה');for(const v of geo.entries)link(el(g,'div'),[v.number,v.name,v.status].filter(Boolean).join(' · '),v.url)}
  el(details,'p','שטח חלקה אינו שטח מותר לבנייה. דירות, דיירים ובעלי זכויות נספרים בנפרד.','mx-sub');
 }
 function statusView(){
  st.replaceChildren();el(st,'h2','סטטוס בדיקת הנכס');
  el(st,'p',scanNote||'בודק את תיק הנכס…','mx-sub');
  const docs=documents.docs,manual=docs.filter(x=>x.partial).length;
  const gap=Object.values(E.rows({p,s,official,geo,documents,verified})).filter(x=>x.conflict).map(x=>x.label);
  if(gap.length)el(st,'p','נמצאו פערים · '+gap.join(' · '),'mx-alert');
  if(loaded)el(st,'p',docs.length+' קבצים בבדיקה · '+docs.filter(d=>d.pages).length+' עם טקסט או קריאה מתועדת · '+manual+' דורשים השלמה או עיון ידני');
  if(s.conclusion)el(st,'p',s.conclusion,'mx-alert');
  if(s.statusReason)el(st,'p',s.statusReason+' (הוועדה המקומית)');if(s.zoningRules)link(st,'הוראות התוכנית',s.zoningRules);
  if(official?.rows){el(st,'p','בדיקת רשויות אחרונה · '+stamp(official.at)+' · '+official.rows.filter(v=>['unavailable','partial'].includes(v.state)).length+' מקורות חלקיים או לא זמינים')}
  const need=Object.values(E.rows({p,s,official,geo,documents,verified})).filter(x=>!x.confirmed&&(x.found.length||['block','parcel','plot','buildingFile','old','people','evacuate','buildings','total','returns','main','service','oldFloors','year'].includes(x.key))).map(x=>x.label);
  if(need.length)el(st,'p','להשלמת אימות · '+need.join(' · '));
  if(documents.pairs.length)el(st,'p','זיהויי חלקות בטקסט המסמכים · '+documents.pairs.slice(0,10).join(' · ')+' (מידע שהתקבל במסמכים, נדרשת הצלבה)');
  const audit=more(st,'פירוט המסמכים שנבדקו');audit.open=documents.docs.length<=6;
  for(const d of docs){
   const f=d.file,entry=more(audit,f.name+' · '+(d.mismatch?'חלקה שונה':d.partial?'נדרש עיון':'טקסט נסרק'));
   link(entry,E.origin(f),f.publicOrigin||drive(f.id));
   el(entry,'p','עדכון '+stamp(f.modified)+' · '+d.pages+' קטעים זמינים'+(d.pair?' · גוש '+d.pair.block+' חלקה '+d.pair.parcel:''));
   for(const hit of d.hits)el(entry,'p',E.tags[hit.key]+' · '+hit.value+' · '+hit.part+' (טעון אימות)');
   const reading=s.readings?.[f.id];if(reading?.modified===f.modified)el(entry,'p',reading.body+' (קריאת מסמך שמורה)');
   if(f.review?.length)el(entry,'p','עמודים לעיון · '+f.review.join(', '));
  }
  const guide=more(st,'בדיקות המשך להתחדשות עירונית');
  el(guide,'p','בודקים בעלות וייצוג, הסכמים ותמורות, תכנון בתוקף והיתרים, כדאיות, בטוחות, דיור חלופי ומסירה. במסלול בינוי פינוי בודקים גם את השלב הראשון ואת האפשרות לעבור לדירות החדשות לפני ההריסה.');
  link(guide,'הרשות הממשלתית להתחדשות עירונית · מדריך לדיירים','https://www.gov.il/he/pages/madrich_pinuy_binuy');
  link(guide,'הרשות הממשלתית · מאגר מתחמים מוכרזים','https://www.gov.il/apps/moch/viewlist/renew/mithamey_maslul_misuy');
  link(guide,'מסמכי הכרזה לפי בקשת יזמים','https://www.gov.il/he/service/declaration-clearing-area-for-construction');
  link(guide,'מינהל התכנון · מידע תכנוני','https://mavat.iplan.gov.il/SV1/');
  button(st,'פתיחת טבלת ההשוואה',()=>activate('data',false))
 }
 function drawings(){
  plansList.replaceChildren();el(plansList,'h2','שרטוטים ותוכניות');
  const line=el(plansList,'div','','er');
  button(line,'תוכניות, מדידות וסיור',()=>c.go('gallery',asset.id),'primary');
  if(edit)button(line,'הוספת שרטוט למדידה',()=>c.go('addVisual',asset.id));
  if(!c.visuals.some(x=>['floor','site'].includes(x.category)))el(plansList,'p','טרם הוגדר שרטוט מדיד. למדידת אורכים ושטחים ולסיור דרושה תוכנית בקנה מידה מתאים.','mx-alert');
  for(const [key,label] of [['approvedDrawing','גיליון שטחים מאושר'],['measuredPlan','מפת מדידה'],['planningMap','מפת תחולה']])if(E.pdf(s[key]))link(plansList,label+' (ארכיון הוועדה)',s[key]);
  const viewer=el(plansList,'div');viewer.hidden=true;
  for(const f of inventory.filter(f=>f.state!=='generated'&&(f.section===0||f.section===2||/תכנית|תוכנית|תשריט|שרטוט|גרמושק|מדידה/.test(f.name)))){
   const row=el(plansList,'div','','mx-file');link(row,f.name,drive(f.id));link(row,'('+E.origin(f)+')',f.publicOrigin);
   if(drive(f.id)&&/\.(pdf|png|jpe?g|webp)$/i.test(f.name))button(row,'צפייה בכרטיס',()=>{
    viewer.hidden=false;viewer.replaceChildren();el(viewer,'strong',f.name+' ('+E.origin(f)+')');
    button(viewer,'סגירת התצוגה',()=>{viewer.replaceChildren();viewer.hidden=true});
    const frame=el(viewer,'iframe');frame.title=f.name;frame.referrerPolicy='no-referrer';
    frame.src='https://drive.google.com/file/d/'+f.id+'/preview';viewer.scrollIntoView({block:'center'})
   });
  }
 }
 function paint(){overview();comparison();statusView();drawings()}
 function activate(key,user){
  const close=user&&selected===key;selected=close?'':key;
  for(const [id,b] of Object.entries(buttons)){
   panels[id].hidden=selected!==id;b.setAttribute('aria-expanded',String(selected===id));
  }
  if(!selected)return;
  if(key==='map')map();
  if(user&&key==='status'&&edit&&!inflight)research(true);
  else if(key!=='map'&&edit&&!inflight&&!loaded)loadDrive(false);
  if(!edit&&!loaded){scanNote='בדיקת תיק פרטי דורשת הרשאת עריכה.';statusView()}
  if(user)nav.scrollIntoView({block:'start'});
 }
 async function loadDrive(force){
  const id=++loading;
  const read=async()=>{
   const r=await sb.from('estate_deal_files').select('inventory,issue,last_scan').eq('asset_id',asset.id).maybeSingle();
   if(r.error||!r.data)throw Error();return r.data
  };
  try{
   let data=await read(),old=data.last_scan;
   if(force){
    const r=await sb.rpc('rescan_estate',{deal:asset.id});
    if(r.error)throw Error();
    for(let n=0;n<20&&space.isConnected&&id===loading;n++){
     if(!r.data&&data.last_scan&&Date.now()-Date.parse(data.last_scan)<30000&&!data.issue)break;
     await wait(1500);data=await read();
     if(data.last_scan!==old&&!data.inventory?.some(x=>x.state==='pending'))break
    }
   }
   if(id!==loading||!space.isConnected)return;
   const sources=[];
   for(let from=0;from<500;from+=10){
    const res=await sb.from('estate_sources').select('file_id,modified,passages').eq('asset_id',asset.id).eq('active',true).order('file_id').range(from,from+9);
    if(res.error||!res.data)throw Error();
    sources.push(...res.data);if(res.data.length<10)break
   }
   if(id!==loading||!space.isConnected)return;
   inventory=data.inventory||[];sourcePages=sources;documents=E.scan(p,inventory,sources,s);space.dataset.scanned=data.last_scan||'';loaded=true;
   scanNote=(data.issue||!data.last_scan||force&&data.last_scan===old&&Date.now()-Date.parse(old)>45000?'הסריקה העדכנית לא אומתה. מוצג המידע הזמין. ':'')+'Google Drive · '+(stamp(data.last_scan)||'ממתין לסריקה');
  }catch{if(id!==loading)return;scanNote='אין אישור לסריקה עדכנית של תיק הנכס. נדרשת בדיקה חוזרת.'}
  if(space.isConnected)paint()
 }
 async function research(deep){
  if(inflight)return;
  if(!c.canWrite()){message.textContent='שמרו תחילה את השינויים בכרטיס והפעילו שוב את הבדיקה.';return}
  inflight=true;runBtn.disabled=true;runBtn.textContent='החקר מתבצע…';
  const notes=[],say=t=>{message.textContent=t};let changed=false,rev=asset.rev;
  const fresh=()=>space.isConnected&&c.isCurrent()&&rev===asset.rev;
  async function apply(payload){
   if(!fresh())throw Error('changed');
   const next=await c.save('asset',asset.title,payload,null,asset.id);
   next.authority=asset.authority;Object.assign(p,next.payload);asset.rev=rev=next.rev;changed=true;
  }
  try{
   say(deep?'סורק את תיק הנכס ובודק במקביל את החלקה מול הרשויות…':'מאתר גוש וחלקה ובודק מסמכי תכנון…');
   const driveCheck=loadDrive(true);
   const [result,coordinate,city]=await Promise.all([
    window.EstateResearch.research({...p,block:'',parcel:''}).catch(()=>null),
    p.block&&p.parcel?window.EstateResearch.research(p).catch(()=>null):null,
    window.EstateTelAviv?.lookup(p).catch(()=>null)
   ]);
   if(!fresh()){say('הכרטיס השתנה במהלך החקר. כדי למנוע דריסה יש לשמור ולבדוק מחדש.');return}
   const municipal=city?.state==='review'?city:null;
   const mapped=result?.state==='review'?result.cad:null;
   const byAddress=mapped||municipal?.cad;
   const identities=[p,mapped,coordinate?.cad,municipal?.cad].filter(Boolean);
   const mismatch=['block','parcel'].some(k=>new Set(identities.filter(v=>v[k]).map(v=>+v[k])).size>1);
   if(asset.authorityConflict||mismatch||['conflict','ambiguous'].includes(city?.state)||[result,coordinate].some(x=>x?.state==='conflict'||x?.state==='ambiguous'&&!municipal)){
    say('הזיהוי אינו חד משמעי. בדקו את הכתובת, הגוש והחלקה במפ״י. השדות לא שונו.');return
   }
   let g=mapped?result:coordinate?.state==='review'?coordinate:municipal?{state:'review',cad:municipal.cad,entries:[],issues:['maps']}:null;
   if(city&&!municipal)notes.push('לא זוהתה כתובת עירונית מדויקת. מוצגים המקורות האחרים ותוצאות קודמות אם ישנן');
   if(municipal?.failed.length)notes.push('הבדיקה העירונית חלקית');
   if(g?.issues?.length)notes.push('לא כל שכבות המפה הארצית זמינות. מוצגים הממצאים מהמקורות שהשיבו');
   if(!g?.cad)await driveCheck;
   if(!g?.cad&&documents.pairs.length===1&&!p.block&&!p.parcel){
    const [block,parcel]=documents.pairs[0].split('/');
    const other=await window.EstateResearch.research({...p,block,parcel,street:'',house:''}).catch(()=>null);
    const norm=x=>String(x||'').replace(/^רחוב\s+/,'').replace(/\s+/g,'');
    if(other?.state==='review'&&other.cad&&other.address?.street&&other.address?.house&&['street','house'].every(k=>norm(other.address[k])===norm(p[k])))g=other;
   }
   if(!fresh()){say('הכרטיס השתנה במהלך החקר. כדי למנוע דריסה יש לשמור ולבדוק מחדש.');return}
   if(g?.state==='review'&&g.cad){
    const next=window.EstateAuthorities.filled(p,g)||{...p};
    const located={...p.located};
    for(const k of ['block','parcel'])if(!p[k])located[k]=municipal?'עיריית תל אביב יפו · כתובות':byAddress?'מפת חלקות לפי כתובת':'מסמך בתיק ומפת חלקות';
    if(municipal){
     for(const k of ['buildingFile','permitRef']){
      const item=municipal.findings[k];
      if(item&&!next[k]){next[k]=item.value;located[k]=item.source}
     }
     const location=Object.fromEntries(['market','city','street','house','block','parcel'].map(k=>[k,String(next[k]||'')]));
     next.survey={...E.current(p),location,municipal:{at:municipal.at,findings:municipal.findings,failed:municipal.failed}};
     const prior=E.current(p)?.municipal;
     if(prior&&municipal.failed.length)for(const [key,h] of Object.entries(prior.findings)){
      if(!municipal.findings[key]&&municipal.failed.some(name=>h.source.includes('· '+name))){
       municipal.findings[key]={...h,confirmed:false,source:h.source.split(' · בדיקה קודמת')[0]+' · בדיקה קודמת '+stamp(h.asOf||prior.at),asOf:h.asOf||prior.at};
      }
     }
    }
    if(E.positive(next.block)&&E.positive(next.parcel)&&(municipal||!p.block||!p.parcel)){
     if(next.renewal&&['block','parcel','buildingFile','permitRef'].some(k=>next[k]!==p[k]))next.renewal={...next.renewal,checked:false};
     await apply({...next,located});
    }
    geo={...g,municipal:municipal||geo?.municipal};official=null;
    if(!byAddress)notes.push('הכתובת לא אומתה בנפרד. הבדיקה לפי גוש וחלקה');
    documents=E.scan(p,inventory,sourcePages,s);
   }else notes.push('מפת החלקות לא החזירה זיהוי חדש');
   if(!p.block||!p.parcel){say('הזיהוי עדיין בבדיקה. עיינו במסמכים בסטטוס ובאיתור החלקה לפי הכתובת במיקום. לא נשמר ניחוש.');return}
   if(!fresh()){say('הכרטיס השתנה במהלך החקר. כדי למנוע דריסה יש לשמור ולבדוק מחדש.');return}
   paint();
   say('בודק תוכניות, בעלות, מגבלות ותיק בניין לפי החלקה…');
   const lookup=await Promise.allSettled([window.EstateOfficial.lookup(sb,asset),window.EstateRegisters.lookup(p,[0,1,2,3,4,5,6,7],undefined,v=>{
    if(fresh()){say('התקבלו נתוני החלקה. ממשיך בהצלבת מסמכים, תוכניות ועסקאות…');geo={...geo,crossCheck:{findings:v.findings,notes:v.notes,url:v.parcelUrl,date:v.at}};paint()}
   })]);
   if(!fresh()){say('הכרטיס השתנה במהלך החקר. כדי למנוע דריסה יש לשמור ולבדוק מחדש.');return}
   if(lookup.some(x=>['mismatch','identity'].includes(x.reason?.message))){say('חוסר התאמה בזיהוי החלקה במקור חיצוני. יש לרענן ולבדוק מול הוועדה.');return}
   const current=lookup[0].value,registry=lookup[1].value;
   if(!current)notes.push('אין תשובה עדכנית מהשירות הממשלתי');else{
    official=current;
    const entry=current.rows.find(r=>r.buildings?.length);
    if(entry?.state==='ok'&&entry.buildings.length===1&&!p.buildingFile)await apply({...p,buildingFile:entry.buildings[0],located:{...p.located,buildingFile:'ועדה מקומית'}});
    if(entry?.buildings.length>1)notes.push('יש לזהות את הבניין המתאים מבין כמה תיקים');
    if(current.rows.some(x=>['partial','unavailable'].includes(x.state)))notes.push('חלק מבדיקות הרשויות דורשות השלמה');
   }
   if(!registry)notes.push('מאגר הארכיון לא השיב. נתונים קודמים מוצגים עם מועד הבדיקה');
   if(registry?.issues?.length)notes.push('חלק ממאגרי הארכיון לא השיבו');
   if(registry?.findings){
    const location=Object.fromEntries(['market','city','street','house','block','parcel'].map(k=>[k,String(p[k]||'')]));
    const register={at:registry.at,findings:registry.findings};
    await apply({...p,survey:{...E.current(p),location,register}});
   }
   await driveCheck;
   documents=E.scan(p,inventory,sourcePages,s);
   if(!loaded||scanNote.includes('לא אומתה'))notes.push(scanNote);
   if(!fresh()){say('הכרטיס השתנה במהלך החקר. כדי למנוע דריסה יש לשמור ולבדוק מחדש.');return}
   const snapshot={...(geo||{state:'unavailable',entries:[],issues:['maps']}),revision:rev,date:g?.cad?c.today():geo?.date||'',inspection:official,recheck:new Date().toISOString(),reviewNotes:notes.slice()};
   if(registry)snapshot.crossCheck={...registry,url:registry.parcelUrl,date:registry.at};
   if(new Blob([JSON.stringify(snapshot)]).size>=460000&&snapshot.municipal?.plans){
    snapshot.municipal={...snapshot.municipal,plans:snapshot.municipal.plans.slice(0,25)};notes.push('רשימת תוכניות מקוצרת. הרשימה המלאה בקישור למפה');
   }
   if(new Blob([JSON.stringify(snapshot)]).size<460000){
    await c.save('research',asset.title,snapshot,asset.id);geo=snapshot;notes.push('ממצאי החקר נשמרו');
   }else notes.push('המידע גדול לשמירה. יש לחזור למקורות');
   if(!fresh()){say('הכרטיס השתנה במהלך החקר. כדי למנוע דריסה יש לשמור ולבדוק מחדש.');return}
   if(admin){
    const request_id=crypto.randomUUID();
    const r=await sb.rpc('queue_estate_package',{deal:asset.id,revision:rev,request_id,picked:[],checks:[0,1,2,3,4,5,6,7,8]});
    notes.push(!r.error&&r.data===request_id?'איסוף מסמכים בלבד ממשיך ברקע':'קליטת איסוף המסמכים לא אומתה. בדקו אם כבר מתבצע איסוף');
    files.dispatchEvent(new Event('mxRefresh'));
   }else notes.push('איסוף נוסף לדרייב דורש מנהל');
   say(notes.join(' · '));paint()
  }catch{say('לא ניתן לאמת את השלמת החקר. המידע הקודם נשמר. יש לרענן את הכרטיס ולבדוק את המקורות.')}
  finally{
   inflight=false;runBtn.disabled=!edit;runBtn.textContent='חקר';
   if(changed&&fresh()){resume={id:asset.id,key:selected||'data',notice:message.textContent};c.refresh(resume.key)}
  }
 }
 files.addEventListener('driveSnapshot',e=>{
  const f=e.detail?.f;
  if(!f?.inventory||inflight)return;
  if(!loaded&&selected!=='status'){inventory=f.inventory;drawings()}
  if(loaded&&f.last_scan&&f.last_scan!==space.dataset.scanned){space.dataset.scanned=f.last_scan;loadDrive(false)}
 });
 const pending=resume?.id===asset.id?resume:null;resume=null;
 paint();if(pending?.notice)message.textContent=pending.notice;
 if(pending||c.auto){activate(pending?.key||'plans',false);nav.scrollIntoView({block:'start'})}
}
window.EstateWorkspace={bind,resume(id,key){if(resume?.id!==id)resume={id,key}}};
})();
