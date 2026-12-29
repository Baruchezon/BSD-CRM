(()=>{
'use strict';
const id=v=>/^[\w-]{10,150}$/.test(v||''), digits=v=>/^\d{1,12}$/.test(v||'');
const fmt=n=>Number(n).toLocaleString('he-IL',{maximumFractionDigits:2});
function el(p,t,s='',c=''){const x=document.createElement(t);x.textContent=s;x.className=c;p.append(x);return x}
function button(p,label,fn,gold=false){const b=el(p,'button',label,gold?'primary':'btn');b.type='button';b.onclick=fn;return b}
function link(p,s,url,source='',collected=false){const x=el(p,'a',s+' '+window.MatrixProvenance.linkLabel(url,source,collected));x.href=url;x.target='_blank';x.rel='noopener noreferrer';return x}
function group(parent,label){const x=el(parent,'details');el(x,'summary',label);return x}
const file=v=>'https://drive.google.com/file/d/'+v+'/view';
const byAddress=(a,b)=>['market','city','street','house'].every(k=>a[k]===b[k]);
async function enrich(sb,out){
 const assets=out.filter(x=>x.kind==='asset'&&x.payload.market==='IL');
 if(!assets.length)return;
 try{
  const {data,error}=await sb.from('estate_authority_sources').select('asset_id,inputs,summary,checked_at');
  if(error)throw error;
  const index=new Map((data||[]).map(x=>[x.asset_id,x]));
  for(const r of assets){
   const v=index.get(r.id),p=r.payload,s=v?.summary;
   if(!s||!byAddress(p,v.inputs))continue;
   if(['block','parcel','buildingFile','lot'].some(k=>p[k]&&s[k]&&String(p[k])!==String(s[k]))){r.authorityConflict=true;continue}
   r.authority=v;
   const work=s.workingClass||v.inputs.workingClass;
   if(work?.revision===r.rev&&work.subtype==='evacuation'&&p.type==='homeType'&&p.subtype==='building'){
    p.type='renewal';p.subtype=work.subtype;
   }
   for(const k of ['block','parcel','lot','buildingFile','planRef'])if(!p[k]&&s[k])p[k]=s[k];
  }
 }catch{for(const a of assets)a.authorityOffline=true}
}
function filled(p,res){
 if(p.market!=='IL'||!res?.cad||res.state!=='review')return;
 const c=res.cad,d={...p},values={city:c.city,block:c.block,parcel:c.parcel,...res.address};
 let changed=false;
 for(const [k,v] of Object.entries(values))if(!p[k]&&v){d[k]=String(v);changed=true}
 if(changed)return d;
}
function complete(form,suggest,assets){
 const f=form.elements,wrapper=el(document.createElement('div'),'div','','az-form');
 f.parcel.closest('label').after(wrapper);
 const msg=el(wrapper,'span');msg.role='status';
 let last='',serial=0;
 function params(){return Object.fromEntries(['market','city','street','house','block','parcel'].map(k=>[k,f[k].value.trim()]))}
 async function lookup(){
  suggest();const p=params();if(p.market!=='IL')return;
  const ids=digits(p.block)&&digits(p.parcel);
  if(!ids&&!(p.street&&p.house&&p.city)){msg.textContent='מלאו עיר, רחוב ומספר או גוש וחלקה';return}
  const key=JSON.stringify(p),token=++serial;
  last=key;msg.textContent='בודק כרטיסים קיימים…';
  const known=assets.filter(x=>x.authority&&(ids?x.payload.block===p.block&&x.payload.parcel===p.parcel&&['street','house','city'].every(k=>!p[k]||p[k]===x.payload[k]):byAddress(x.payload,p)));
  const existing=known.length===1?known[0].payload:null;
  const out=existing?{state:'review',cad:{block:existing.block,parcel:existing.parcel,city:existing.city},address:{street:existing.street,house:existing.house}}:null;
  if(!form.isConnected||token!==serial||JSON.stringify(params())!==key)return;
  const d=filled(p,out)||p;
  if(!out?.cad||out.state!=='review'){msg.textContent='אין כרטיס קיים עם זיהוי זה. שמרו את הכרטיס לבדיקת חקר, או פתחו את מפת מפ״י ידנית.';return}
  for(const k of ['city','street','house','block','parcel'])if(!f[k].value&&d[k])f[k].value=d[k];
  if(!f.title.value)f.title.value=d.street&&d.house?d.street+' '+d.house+', '+d.city:'גוש '+d.block+' חלקה '+d.parcel;
  last=JSON.stringify(params());
  msg.textContent=(existing?'קיים כרטיס עם זיהוי מתאים. ':'')+(d.street&&d.house?'בדקו את ההתאמה לפני שמירה':'החלקה זוהתה. כתובת מדויקת לא אומתה');
 }
 button(wrapper,'השלמת כתובת או גוש וחלקה',lookup);
 link(wrapper,'איתור במפה','https://www.gov.il/apps/mapi/parcel_address/parcel_address.html');

}
const groups=[
 ['תב״ע ומסמכי התוכנית','כל התוכניות החלות והמופקדות, תקנונים, תשריטים, נספחים, שינויים ופרסומים',['תקנון','תשריט','ייעוד','הוראות','תכנית','תוכנית']],
 ['זכויות בנייה','מידע תכנוני, שימושים, שטחים עיקריים ושירות, צפיפות, קומות, גובה, קווי בניין, הפקעות, ניצול ויתרה',['זכויות','שטח עיקרי','שטחי שירות','קומות','קווי בניין','תכסית','צפיפות']],
 ['תיק בניין','תיק בניין מלא, תוכניות הגשה חתומות, חתכים, חזיתות, מדידות, טבלאות שטחים וחניה',['תיק בניין','שטח בנוי','מגרש','חתך','קומת','שטחים','חניה']],
 ['היתרים ובקשות','היתרים חתומים, בקשות, החלטות ועדה, הקלות, התנגדויות ותנאים שטרם הושלמו',['היתר','בקשה','ועדה','החלטה','אגרות','תנאים']],
 ['טופס 4 ואכלוס','אישורי אכלוס, טופס 4 ותעודות גמר',['טופס 4','תעודת גמר','אכלוס']],
 ['בעלות והערות','מסמכי רישום המצויים בתיק, זיקות הנאה והערות לפי הרשאת העיון',['משכנת','הערת אזהרה','בעלות','חכירה','זיקת הנאה']],
 ['עסקאות רשות המסים דרך גרסאות לעם','נתוני השוואה פומביים בסביבת הנכס, אם נמצאים בתיק',['מחיר למ','השוואה','עסקאות','תאריך עסקה']],
 ['היטלים ומגבלות','מידע על היטל השבחה, חיובי פיתוח, שימור, צווי הריסה וחריגות בנייה ככל שמותר למסור',['השבחה','שימור','חריגות','הריסה','עתיקות']]
];
const localDate=s=>/^\d{4}-\d\d-\d\d/.test(s)?s.slice(0,10).split('-').reverse().join('.'):'לא אומת';
function paintRegisters(box,d,saved=false){
 const text=(parent,t)=>el(parent,'p',t);
 const url=(parent,name,v)=>{if(/^https:\/\/www\.over\.org\.il\/(?:api|versions)\//.test(v))link(parent,name,v)};
 el(box,'strong','גרסאות לעם · '+localDate(d.at)+' · גוש וחלקה '+d.key.replace(/-0-/,'/'));
 if(!saved)for(const t of d.notes)text(box,t);
 if(d.issues.length)el(box,'p','לא התקבל מידע תקין בחלק מהבדיקות · '+d.issues.join(' · '),'az-warn');
 if(d.snapshot||d.scope){
  el(box,'p','מועד העותק '+localDate(d.snapshot)+' · העסקה האחרונה במאגר '+localDate(d.last)+' · המקור אינו חיבור ישיר לרשות המסים.','az-warn');
  url(box,'מקור נתוני רשות המסים',window.EstateRegisters.source);
  link(box,'כניסה למאגר הרשמי','https://www.gov.il/he/service/real_estate_information/');
  const show=(rows,title,open)=>{
   if(!rows.length)return;
   const g=group(box,title+' · '+rows.length);g.open=open;
   for(const v of rows){
    const r=el(g,'div','','az-doc'),c=el(r,'div');
    el(c,'strong',[v.address,localDate(v.date),v.nature].filter(Boolean).join(' · '));
    el(c,'div',[v.id,v.area?fmt(v.area)+' מ״ר':'שטח חסר',v.mapId?'גובמאפ '+v.mapId:v.share?'חלק נמכר '+fmt(v.share*100)+'%':'חלק נמכר לא ידוע'].join(' · '),'az-caption');
    el(r,'b',fmt(v.amount)+' ₪',v.share===1||v.mapId&&!v.check?'':'az-warn');
   }
  };
  show(d.history,'עסקאות בחלקה לפי גוש, חלקה ותת חלקה',!saved);
  show(d.nearby,'עסקאות בסביבה · '+d.scope,false);
  if(d.mapParcel?.length||d.mapNearby?.length){
   el(box,'strong','גובמאפ · עסקה אחרונה במאגר '+localDate(d.mapLast));
   text(box,'אלו רשומות נפרדות לצורך הצלבה. הן עשויות להציג אותה עסקה במחיר אחר או במלואה.');
   show(d.mapParcel,'גובמאפ · החלקה',false);
   show(d.mapNearby,'גובמאפ · '+d.scope,false);
  }
  text(box,'עסקה חלקית מוצגת במחיר שדווח לחלק הנמכר. כתובות הרחוב מבוססות על הצלבה גאוגרפית. אין להסיק מכאן מחיר לנכס כולו.');
 }
 if(d.plans.length){
  const g=group(box,'מינהל התכנון · '+d.plans.length+' תוכניות לבדיקת תחולה');
  text(g,'חפיפה במפה אינה קובעת זכויות. יש לבדוק תקנון, תשריט ותנאים מול הוועדה.');
  for(const x of d.plans){
   const t=[x.number,x.name,x.status].filter(Boolean).join(' · ');
   if(/^https:\/\/mavat\.iplan\.gov\.il\/SV4\/[\d/]+$/.test(x.url))link(el(g,'div'),t,x.url,x.source||'מינהל התכנון',true);else text(g,t);
  }
 }
 if(d.filtered||d.truncated)text(box,'מוצג מדגם מסונן. ייתכנו תוצאות נוספות במקור.');
 const details=group(box,'מקורות ואימות · '+d.checks.length+' תשובות');
 url(details,'פרטי החלקה',d.parcelUrl);
 for(const x of d.checks)url(el(details,'div'),x.label+(x.count==null?'':x.count?' · '+x.count:' · אין רשומות תואמות במקור'),x.url);
 text(details,'מידע חסר או תוצאה ריקה אינם שוללים זכויות, מגבלות או חובות.');
}
window.EstateRegisterView=paintRegisters;
function bind(ctx){
 const {root,sb,asset,save,edit,today,tasks,onOpen,onEvidence}=ctx,box=root.querySelector('#estateAuthority');if(!box)return;
 const p=asset.payload,s=asset.authority?.summary||{},q=Number(ctx.research?.revision)===asset.rev?ctx.research:null;
 const b=p.block,h=p.parcel,ok=digits(b)&&digits(h),re=p.city==='רחובות',ns=p.city==='נס ציונה';
 const rh='https://rechovot.complot.co.il/',nz='https://nes.bartech-net.co.il/',gov='https://www.gov.il/he/',office=gov+'pages/contact_committee_institution';
 const entry=re?rh+'buildings/':ns?nz+'SearchBuildingArchive.aspx':office;
 const building=re&&digits(p.buildingFile)?entry+'#building/'+p.buildingFile:entry;
 const plot=re&&ok?entry+'#gush/'+b+'/'+h:ns&&ok?'https://mg2.gis-net.co.il/NessZionaGis/#/?interface=parcels&params='+b+','+h:'https://www.govmap.gov.il/';
 const planned=re?rh+'citybuildingdesign/taba/':ns?nz+'SearchCityPlan':'https://mavat.iplan.gov.il/';
 const rights=re?rh+'planning_info_permit/':ns?nz+'הזמנת-מידע-תכנוני/':office;
 const register=gov+'service/land_registration_extract/',sales=gov+'service/real_estate_information/';
 const applications=re?rh+'iturbakashot/':ns?nz+'SearchPermitApplication':office;
 const request=v=>!digits(v)?applications:re?entry+'#request/'+v:ns?nz+'PermitApplicationDetails?Definement_Entity_Type=72&Entity_Type=P&Entity_Number='+v:office;
 const portals=[planned,rights,building,applications,building,register,sales,office];
 const location=[p.street,p.house,p.city].filter(Boolean).join(' ')||asset.title;
 const identifiers=[['גוש',b],['חלקה',h],['מגרש',p.lot],['תיק בניין',p.buildingFile],['שטח חלקה',s.area||q?.cad?.area?fmt(s.area||q.cad.area)+' מ״ר':'']].filter(v=>v[1]).map(v=>v.join(' ')).join(' · ');
 box.dir='rtl';box.lang='he';
 const bar=el(box,'div','','az-row');
 el(bar,'h2','תכנון, זכויות ותיק בניין');
 if(edit)button(bar,'רענון מפות ותוכניות',ctx.refresh);
 const statusPlan=el(box,'div',asset.planStatus||'בדיקה ראשונה · תב״ע, זכויות בנייה, תיק בניין והיתרים. יש לאמת את התוצאות מול מסמכי הוועדה.','az-caption');
 statusPlan.id='intakeStatus';
 el(box,'strong',identifiers||'גוש וחלקה טרם זוהו','az-id');
 if(asset.authorityOffline||asset.authorityConflict)el(box,'p',asset.authorityConflict?'פרטי הנכס שונים מהזיהוי שבמקור. הנתונים הקודמים הוסתרו':'נתוני הוועדה לא נטענו. נסו לרענן את הכרטיס','az-warn');
 if(asset.authority)el(box,'div','בדיקת מקורות מיום '+new Date(asset.authority.checked_at).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'})+' · כתובת נוספת '+s.alias,'az-caption');
 else if(q?.cad)el(box,'div','זיהוי ממפה לבדיקה · '+q.date+' · '+(q.cad.status||'')+' · '+(q.authority||''),'az-caption');
 if(asset.researchMiss||q?.state&&q.state!=='review'||q?.issues?.length)el(box,'div','בדיקת המפות חלקית. יש לאמת את הזיהוי והתוכניות מול הוועדה.','az-warn');
 if(p.type==='renewal')el(box,'p','מסלול החישוב נבחר לצורכי בדיקה. הסיווג בכרטיס אינו אישור תכנוני להתחדשות עירונית.','az-caption');
 if(s.permits)el(box,'p',s.permits);
 const proof=el(box,'div','','az-caption');
 if(edit)sb.from('estate_deal_files').select('inventory,field_sources').eq('asset_id',asset.id).maybeSingle().then(r=>{
  if(!box.isConnected||r.error)return;
  const f=window.MatrixProvenance.fieldEvidence(r.data||{},p);
  for(const [key,label] of [['building_file','תיק בניין'],['permit_application','בקשה להיתר'],['signed_permit','היתר חתום']]){
   const x=f[key];if(x?.grade==='verified')link(el(proof,'div'),label+' '+x.value+' · מסמך ועדה · '+x.source_date+(x.source_page?' · עמ׳ '+x.source_page:''),x.url,x.source,true);
   else if(x?.status)el(proof,'p',label+' · '+x.status+(x.status_asof?' · '+x.status_asof:''));
  }
 }).catch(()=>{});
 window.EstateOfficial?.bind({box,asset,sb,s,p,el,group,link,button,fmt});
 const historyNote=el(box,'div','','az-caption');
 const top=el(box,'div','','az-row'),docBtn=button(top,'מסמכי הנכס',()=>openPanel(docs),true);
 button(top,'ניתוח תב״ע וזכויות',()=>analyze([0,1]),true);
 button(top,'בדיקות ובקשות',()=>openPanel(ask),true);
 button(top,p.type==='renewal'?'טבלת התחדשות עירונית':'שווי ודוח אפס',()=>openPanel(zero),true);
 function openPanel(x){x.open=true;x.scrollIntoView({block:'start',behavior:'instant'})}
 const checksView=group(box,'נתוני רשויות ועסקאות ללא הפקת דוח');
 const choicesBar=el(checksView,'div','','az-row'),answer=el(checksView,'div');answer.setAttribute('aria-live','polite');
 el(checksView,'small','קריאה בלבד. אין יצירת מסמך, הזמנה בתשלום או שינוי בכרטיס.','az-caption');
 async function retrieve(indices){
  openPanel(checksView);
  if(checksView.dataset.pending)return;
  answer.replaceChildren();
  const block=b||q?.cad?.block,parcel=h||q?.cad?.parcel;
  if(!digits(block)||!digits(parcel)||asset.authorityConflict||['ambiguous','conflict'].includes(q?.state)){
   el(answer,'p','נדרש זיהוי חד משמעי של גוש וחלקה. יש לרענן את נתוני המפה ולוודא את הכתובת.','az-warn');return;
  }
  checksView.dataset.pending='1';
  const buttons=[...choicesBar.querySelectorAll('button'),taxLookup];
  buttons.forEach(v=>v.disabled=true);
  el(answer,'p','בודק התאמת חלקה ומקורות ציבוריים…');
  try{
   const d=await window.MatrixRegistryLookup(asset.id,indices);
   answer.replaceChildren();paintRegisters(answer,d);
  }catch(e){
   answer.replaceChildren();el(answer,'p',e.message==='mismatch'?'זיהוי החלקה אינו תואם. נתונים לא הוצגו.':'המאגר לא החזיר תשובה תקינה. אפשר לנסות שוב.','az-warn');
   link(answer,'פתיחה ברשות המסים',sales);
  }finally{delete checksView.dataset.pending;buttons.forEach(v=>v.disabled=false)}
 }
 link(top,'רשות המסים · כניסה לשירות הרשמי',sales);
 const taxLookup=button(top,'עסקאות מארכיון ומגובמאפ',()=>retrieve([6]),true);
 button(choicesBar,'עסקאות בחלקה ובסביבה',()=>retrieve([6]));
 button(choicesBar,'תכנון, רישום ומגבלות',()=>retrieve([0,1,5,7]));
 button(choicesBar,'בדיקת כל מקורות הארכיון',()=>retrieve([0,1,5,6,7]));
 const docs=group(box,'מסמכים מהדרייב וקישורים לרשויות'),list=el(docs,'div');
 const sources=el(docs,'div','','az-row');
 for(const [title,url] of [['גוש וחלקה','https://www.gov.il/apps/mapi/parcel_address/parcel_address.html'],['מפת החלקה',plot],['תיק בניין',building],['תב״ע',planned],['מידע לזכויות',rights],['בקשות והיתרים',applications],['נסח טאבו',register],['בית משותף',gov+'service/common_house_files/'],['עסקאות רשות המסים',sales],['מינהל התכנון','https://mavat.iplan.gov.il/'],['תוכניות רמ״י','https://apps.land.gov.il/TabaSearch/']])link(sources,title,url);
 el(docs,'small','חלק מהשירותים דורשים הזדהות, הרשאת עיון או תשלום. פתיחת קישור אינה הזמנה.');
 const files=root.querySelector('#estateFiles');
 let stamp='';
 function inventory(f,connected){
  const files=(f?.inventory||[]).filter(x=>id(x.id)&&[0,1,2,3].includes(+x.section));
  const k=JSON.stringify([files.map(x=>[x.id,x.name,x.state]),f?.sections,connected,f?.issue]);if(stamp===k)return;stamp=k;
  const n=files.filter(x=>+x.section===2).length;
  docBtn.textContent=n?'מסמכי תכנון בדרייב · '+n:'מסמכי הנכס';
  list.replaceChildren();
  if(!connected||f?.issue)el(list,'p','ייתכן שהרשימה חלקית. יש לבדוק סנכרון דרייב.','az-warn');
  for(const i of [2,0,1,3]){
   const rows=files.filter(x=>+x.section===i);
   if(!rows.length&&!id(f?.sections?.[i]))continue;
   const g=group(list,['שרטוטים','שמאות ודוחות אפס','תב״ע, תיק בניין והיתרים','הסכמים וזכויות'][i]+' · '+rows.length);
   g.open=i===2;
   if(id(f?.sections?.[i]))link(g,'פתיחת התיקייה בדרייב','https://drive.google.com/drive/folders/'+f.sections[i]);
   for(const item of rows.sort((a,b)=>a.name.localeCompare(b.name,'he'))){
    const row=el(g,'div','','az-doc');link(row,item.name+' ('+window.MatrixProvenance.classification(item)+') '+window.MatrixProvenance.fileLabel(item),file(item.id),'Google Drive');
    if(i===2&&/\.pdf$/i.test(item.name))button(row,'ניתוח מסמך',()=>analyze([0,1,2,3],item));
   }
  }
 }
 if(edit)files.addEventListener('driveSnapshot',e=>{
   inventory(e.detail.f,e.detail.connected);
   historyNote.textContent=e.detail.f?.archive_status?.rev===asset.rev?e.detail.f.archive_status.message:'';
   const reports=(e.detail.f?.inventory||[]).filter(v=>(!s.financeNotice||Date.parse(v.modified)>Date.parse(asset.authority.checked_at))&&(+v.section===5||id(s.study)&&v.id===s.study)&&id(v.id)&&/דוח אפס/.test(v.name)&&/\.pdf$/i.test(v.name)).sort((a,b)=>String(b.modified).localeCompare(String(a.modified)));
   let pdf=top.querySelector('.az-pdf');
   if(!reports.length){pdf?.remove();return}
   if(!pdf){pdf=link(top,'דוח אפס בדרייב · טיוטה',file(reports[0].id));pdf.className='az-pdf'}
   pdf.href=file(reports[0].id);pdf.textContent='דוח אפס בדרייב · טיוטה '+window.MatrixProvenance.fileLabel(reports[0]);
  });
 else el(list,'p','גישה למסמכים פרטיים בהתאם להרשאות הכרטיס');
 if(edit&&id(s.appraisal))link(top,'דוח השמאי המקורי (מקור לא אומת)',file(s.appraisal),'Google Drive');
 const analysis=group(box,'ממצאי התכנון, הרישוי והרישום');
 const evidence=el(analysis,'div');
 const ask=group(box,'איסוף מסמכים והפקה לפי בחירה');
 const opts=el(ask,'div','','az-grid');
 const boxes=groups.map(([label],i)=>{
   const wrap=el(opts,'div'),l=el(wrap,'label'),x=el(l,'input');x.type='checkbox';x.checked=false;
   el(l,'span',label);link(wrap,'פתיחה במקור',portals[i]);return x
 });
 const archive=el(el(opts,'div'),'label'),previous=el(archive,'input');previous.type='checkbox';previous.checked=false;
 el(archive,'span','איתור חומר ישן בפעילות נדל״ן');
 el(ask,'p','הפק אוסף מסמכים מהמקורות הנתמכים ומפיק גם את הדוחות שסומנו למטה. אם לא סומן דוח, יתבצע איסוף בלבד. נסח, עסקאות רשות המסים וחיובים טעונים אימות נפרד.');
 const choices=()=>boxes.flatMap((x,i)=>x.checked?[i]:[]);
 const current=()=>choices().concat(previous.checked?[8]:[]);
 const share=()=>{draft.hidden=true;status.textContent='';files.dispatchEvent(new CustomEvent('estatePicks',{detail:{checks:current()}}))};
 const controls=el(ask,'div','','az-row');
 if(edit){
   const send=button(controls,'הפק',()=>files.dispatchEvent(new CustomEvent('collectEstate',{detail:{checks:current()}})),true);
   send.hidden=true;files.addEventListener('collectionReady',e=>{send.hidden=!e.detail.admin;send.disabled=e.detail.busy||!(e.detail.checks.length+e.detail.reports);[...boxes,previous].forEach((x,i)=>x.checked=e.detail.checks.includes(i));send.textContent=e.detail.reports?'הפקת '+e.detail.reports+' דוחות':'איסוף בלבד ללא דוח';send.title=e.detail.reports?("מספר דוחות מסומנים "+e.detail.reports):"איסוף בלבד"});
 }
 button(controls,'הכול',()=>{[...boxes,previous].forEach(x=>x.checked=true);share()});
 button(controls,'ניקוי',()=>{[...boxes,previous].forEach(x=>x.checked=false);share()});
 button(controls,'בדיקת המסומן בתיק',()=>analyze(choices()));
 const draft=el(ask,'div');draft.hidden=true;
 const note=el(draft,'textarea');note.rows=10;note.setAttribute('aria-label','נוסח הבקשה');
 const actions=el(draft,'div','','az-row'),status=el(ask,'p');status.role='status';
 button(controls,'הכנת בקשה למסומן',()=>{
  const picks=choices();if(!picks.length){status.textContent='יש לבחור בדיקה';return}
  note.value=['לכבוד אגף ההנדסה והוועדה המקומית '+(p.city||''),'אבקש לקבל לעיון את מסמכי הנכס בכתובת '+location,identifiers,...(picks.includes(1)&&s.committeeQuestions||[]),...picks.map((i,j)=>String(j+1)+'. '+groups[i][1]),'אבקש לקבל קישורים או עותקים דיגיטליים. אם נדרש תשלום או ייפוי כוח, נא לעדכן מראש.','תודה רבה'].join('\n');
  status.textContent='הוכנה טיוטה לעריכה. הבקשה טרם נשלחה.';draft.hidden=false;
  actions.replaceChildren();
  button(actions,'העתקה',async()=>{try{await navigator.clipboard.writeText(note.value);status.textContent='הנוסח הועתק'}catch{note.select();status.textContent='הטקסט סומן להעתקה ידנית'}});
  link(actions,'מעבר לרשות',re?rh+'archives/':ns?'https://nzc.org.il/104/':office);
  if(edit)button(actions,'שמירת משימה למעקב',async e=>{
    if(!note.value.trim())return;const bt=e.currentTarget;bt.disabled=true;
    try{
      const saved=await save('task','השלמת מסמכי תכנון · '+picks.map(i=>groups[i][0]).join(' · '),{date:today(),done:false,notes:note.value},asset.id);
      status.textContent='נשמרה משימה במרכז המעקב. לא נשלחה פנייה.';button(actions,'פתיחת המשימה',()=>onOpen(saved.id))
    }catch{status.textContent='השמירה נכשלה. נסו שוב';bt.disabled=false}
  },true);
 });
 opts.onchange=share;
 controls.addEventListener('click',e=>{if(['הכול','ניקוי'].includes(e.target.textContent))opts.onchange()});
 for(const task of tasks.filter(x=>x.title.startsWith('השלמת מסמכי תכנון')))button(ask,task.title,()=>onOpen(task.id));
 const zero=group(box,p.type==='renewal'?'טבלת התחדשות עירונית · תכנון, תמורות וכדאיות':'עסקאות, הערכת שווי ודוח אפס');
 if(p.type==='renewal'){zero.open=false;zero.dataset.renewalTable='true';top.after(zero)}
 window.EstateZero?.bind({...ctx,box:zero,s,identifiers,plot,building,sales,location,tools:{el,button,link,group,file,fmt}});

 let version=0;
 async function analyze(picks,doc){
  if(!picks.length){status.textContent='יש לבחור בדיקה';return}
  const seq=++version;evidence.replaceChildren();openPanel(analysis);
  if(doc){
   link(evidence,doc.name,file(doc.id));
   const note=s.readings?.[doc.id];
   if(note?.body&&note.modified===doc.modified)el(evidence,'p',note.body);
   else if(note)el(evidence,'p','גרסת המסמך השתנתה. יש לבדוק את המקור המעודכן.','az-warn');
  }
  if(!doc){
   for(const i of picks){
    const block=el(evidence,'article');el(block,'h3',groups[i][0]);
    const pieces=[[s.planning],[s.conclusion,s.rights,s.footprint,s.conditions,s.serviceArea,s.verification,s.metro],[s.building],[s.permits,s.history],[],[s.registry],[s.samples?.length?s.samples.length+' עסקאות מדוח השמאי זמינות בלשונית שווי ודוח אפס':s.marketSamples?.length?s.marketSamples.length+' עסקאות ממקור משני, טרם אומתו ברשות המסים':''],[]][i].filter(Boolean);
    for(const text of pieces)el(block,'p',text);
    if(i===1)for(const [url,title] of [[s.measuredPlan,'מפת המדידה בתיק הבניין'],[s.waterPermit,'היתר חתום למאגר המים']]){
     if(/^https:\/\/archive\.gis-net\.co\.il\/Rehovot\/Pirsumim\/\d+\/[a-f0-9-]+\.pdf$/i.test(url||''))link(el(block,'div'),title,url);
    }
    if(i===1&&s.waterRequest&&re&&digits(s.waterRequest))link(block,'בקשת ההיתר למאגר המים בעירייה',request(s.waterRequest));
    if(i===1)el(block,'p','יתרת בנייה לא נקבעה. יש להצליב תוכניות תקפות, מגבלות, שטחים בהיתר ומדידה של הקיים.','az-warn');
    if(i===0){
     for(const [url,label] of [[s.cityInfo,'דף המידע העירוני לחלקה'],[s.planningMap,'מפת התחולה המתוקנת'],[s.zoningRules,'תקנון מעודכן']]){
      if(/^https:\/\/(?:handasi\.complot\.co\.il|archive\.gis-net\.co\.il)\//.test(url||''))link(el(block,'div','','az-row'),label,url)
     }
     for(const [key,label] of s.plans||[])if(digits(key)){
      const row=el(block,'div','','az-doc');
      if(re)link(row,label,entry+'#taba/'+key);
      if(ns){el(row,'b',label);for(const [path,title] of [['takanonim','תקנון'],['tabot','תשריט']])link(row,title,'https://apps.land.gov.il/IturTabotData/'+path+'/merkaz/'+key+'.pdf')}
     }
     const mapEntries=new Map((s.plans||[]).filter(([url])=>/^https:\/\/mavat\.iplan\.gov\.il\//.test(url)));
     for(const v of q?.entries||[]){
      const text=[v.number,v.name,v.status].filter(Boolean).join(' · ');
      if(/^https:\/\/mavat\.iplan\.gov\.il\//.test(v.url))mapEntries.set(v.url,text);else el(block,'p',text)
     }
     if(mapEntries.size){
      const national=group(block,'מינהל התכנון · '+mapEntries.size+' תוצאות במפה');
      national.open=true;
      el(national,'p','התוצאות לפי מיקום. ייתכנו תוכניות משיקות, תוכניות מופקדות וחפיפה לרשימת הוועדה. יש לבדוק תחולה ותוקף בכל מסמך.');
      for(const [url,text] of mapEntries)link(el(national,'div'),text,url);
     }
    }
    if(i===3)for(const [v,t] of s.requests||[])el(block,'p',t+' · רישום בקשה, לא היתר חתום');
    if(i===2&&p.buildingFile)el(block,'p','תיק '+p.buildingFile+' · מסמך מקור מוצג בראש הכרטיס כאשר זוהה; איתור ידני בנפרד.');
    if(!pieces.length&&!(i===0&&s.plans?.length))el(block,'p','אין סיכום מאומת בכרטיס. נדרש עיון במקור.');
    link(block,'איתור ידני באתר הרשות (לא אסמכתה לנתון)',portals[i]);
   }
   if(s.mapImage?.startsWith('data:image/jpeg;base64,')){
    const map=el(evidence,'img');map.alt='מפת סביבה מדוח השמאי';map.style.maxWidth='100%';map.src=s.mapImage;
   }
   if(id(s.appraisal))link(evidence,'דוח המקור של השמאי',file(s.appraisal));
  }
  if(!edit)return;
  const msg=el(evidence,'p','מחפש אסמכתאות בתיק…');const hits=new Set(),seenText=new Set();
  if(doc?.modified&&s.readings?.[doc.id]?.modified===doc.modified&&s.readings[doc.id].body){seenText.add(s.readings[doc.id].body);hits.add(doc.id)}
  for(const i of picks){
   if(seq!==version||!box.isConnected)return;
   try{
    const {data,error}=await sb.rpc('estate_search_pages',{deal:asset.id,words:groups[i][2],...(doc?{source_file:doc.id}:{})});
    if(error||!Array.isArray(data))throw Error();
    const rows=data.filter(x=>id(x.file_id)&&(!doc||doc.id===x.file_id)&&!hits.has(x.file_id+x.part)&&!seenText.has(x.excerpt)).slice(0,3);
    if(!rows.length)continue;
    const g=group(evidence,rows[0].part==='סיכום קריאה במסמך'?'סיכום המסמך והפניות':groups[i][0]+' · קטעים לבדיקה');g.open=!!doc;
    for(const x of rows){
     if(seenText.has(x.excerpt))continue;seenText.add(x.excerpt);hits.add(x.file_id+x.part);link(g,x.title+' · '+x.part,file(x.file_id));el(g,'p',x.excerpt);
    }
   }catch{msg.textContent='חיפוש הטקסט לא הושלם. אפשר לפתוח את המסמכים בדרייב.';return}
  }
  msg.textContent=hits.size?'נמצאו '+hits.size+' קטעים במקורות. יש לבדוק את ההקשר ואת תחולת ההוראות.':'לא נמצא טקסט מתאים. ייתכן שהמסמך סרוק ונדרשת בדיקה ידנית.';
 }
}

function quick({parent,assets,save,today,open,created}){
 const g=group(parent,'פתיחת בדיקה לפי כתובת או גוש וחלקה');
 g.className='az-quick';
 const row=el(g,'div','','az-form');
 const input=(label,placeholder='')=>{const x=el(el(row,'label',label),'input');x.placeholder=placeholder;x.maxLength=100;return x};
 const title=input('כתובת מלאה','רחוב ומספר, עיר'),block=input('גוש'),parcel=input('חלקה');
 for(const x of [block,parcel])x.inputMode='numeric';
 const msg=el(g,'p');msg.role='status';
 const run=button(row,'איתור ופתיחת כרטיס',async()=>{
  const raw=title.value.trim(),m=raw.match(/^(.+?)\s+(\d+[א-ת]?)\s*,?\s+(.{2,})$/);
  const loc={market:'IL',street:m?.[1]?.trim()||'',house:m?.[2]||'',city:m?.[3]?.trim()||'',block:block.value.trim(),parcel:parcel.value.trim()};
  const ids=digits(loc.block)&&digits(loc.parcel);
  if(raw&&!m||!m&&!ids||(loc.block||loc.parcel)&&!ids){msg.textContent='הקלידו רחוב ומספר, עיר או מלאו גוש וחלקה במספרים.';return}
  const same=assets.filter(({payload:p})=>p.market==='IL'&&((m&&byAddress(loc,p))||(ids&&loc.block===p.block&&loc.parcel===p.parcel)));
  if(same.length){
    msg.replaceChildren();msg.textContent='קיים כרטיס מתאים. בדקו את הזיהוי לפני פתיחה.';
    for(const x of same)button(msg,x.title,()=>open(x.id));return
  }
  const inputs=[title,block,parcel,run];inputs.forEach(x=>x.disabled=true);
  try{
   msg.textContent='שומר כרטיס לבדיקה בלבד…';
   const data=loc;
   if(!data.city){msg.textContent='יש להזין עיר מאומתת לפני שמירה. פתחו את מפת מפ״י להשלמה ידנית.';return}
   const name=data.street&&data.house?data.street+' '+data.house+', '+data.city:'גוש '+data.block+' חלקה '+data.parcel+', '+data.city;
   const asset=await save('asset',name,{...data,currency:'ILS',deal:'study',origin:'internal',refDate:today(),unidentified:true,type:'other',subtype:'other',detailType:'טרם סווג',offered:false,planStage:'unknown',permitStage:'unknown',buildStage:'unknown',occupancy:'unknown',formStage:'unknown'},null);
   const res=await window.EstateResearch.saved(asset).catch(()=>({state:'unavailable',entries:[],issues:['maps']}));
   if(res.state!=='stale')try{await save('research',asset.title,{...res,date:today(),revision:asset.rev},asset.id)}catch{asset.researchMiss=true}
   await created(asset,res)
  }catch{msg.textContent='לא הושלמה פתיחת הכרטיס. בדקו את רשימת הנכסים לפני ניסיון חוזר.'}
  finally{inputs.forEach(x=>x.disabled=false)}
 },true);
 el(g,'small','נכס חדש יישמר לבדיקה פנימית בלבד. הזיהוי במפה מצריך אימות, במיוחד בחלקה עם מספר כתובות.');
 link(g,'בדיקה במפה','https://www.gov.il/apps/mapi/parcel_address/parcel_address.html');
}
async function intake(sb,asset,research,admin){
 const p=asset.payload;
 if(p.market!=='IL')return;
 if(!admin){asset.planStatus='המפה נבדקה. איסוף מסמכי תכנון לתיק דורש הרשאת מנהל.';return}
 if(asset.authorityConflict||['ambiguous','conflict'].includes(research?.state)||!((digits(p.block)&&digits(p.parcel))||(p.street&&p.house&&p.city))){
   asset.planStatus='איסוף מסמכי התכנון נעצר. יש לוודא זיהוי חד משמעי בכרטיס.';return
 }
 try{
  const request_id=crypto.randomUUID();
  const r=await sb.rpc('queue_estate_package',{deal:asset.id,picked:[],revision:asset.rev,request_id,checks:[0,1,2,3,4]});
  if(r.error||r.data!==request_id)throw Error();
  asset.planStatus='נפתח איסוף תב״ע, זכויות, תיק בניין והיתרים בלבד. יש לאמת את הממצאים.'
 }catch{asset.planStatus='קליטת האיסוף לא אומתה. בדקו את מצב האיסוף בכרטיס לפני ניסיון חוזר.'}
}
window.EstateAuthorities={intake,quick,enrich,filled,complete,bind};
})();

