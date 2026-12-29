(()=>{
'use strict';
const E=window.EstateFindings,I=window.EstateIntake,N=window.EstateNation;
function el(parent,tag,t='',cls=''){
 const e=document.createElement(tag);e.textContent=t;e.className=cls;if(tag==='button')e.type='button';parent.append(e);return e
}
function button(parent,t,handler,cls='btn'){const b=el(parent,'button',t,cls);b.onclick=handler;return b}
function link(parent,t,url,source='',collected=false){
 if(!/^https:\/\/[^\s]+$/i.test(url||''))return el(parent,'small',t,'mx-sub');
 const a=el(parent,'a',t.startsWith('(')?t:t+' '+window.MatrixProvenance.linkLabel(url,source,collected));a.href=url;a.rel='noopener noreferrer';a.target='_blank';return a
}
function more(p,title){const v=el(p,'details');el(v,'summary',title);return v}
const fmt=n=>Number(n).toLocaleString('he-IL',{maximumFractionDigits:2});
const stamp=t=>t&&Number.isFinite(Date.parse(t))?new Date(t).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Jerusalem'}):'';
function sourceRefs(host,evidence){
 const line=el(host,'small','','mx-evidence-sources');line.append(document.createTextNode('('));
 evidence.forEach((h,n)=>{
  if(n)line.append(document.createTextNode(' · '));
  const label=[h.source||'מקור ראשוני טרם אותר',stamp(h.at),h.provenance,h.confirmed?'':'טעון אימות'].filter(Boolean).join(' | ');
  const direct=window.MatrixProvenance.direct(h.url);
  if(direct){const a=el(line,'a',label);a.href=direct;a.target='_blank';a.rel='noopener noreferrer'}
  else if(window.MatrixProvenance.authority(h.url)){const a=el(line,'a',label+' · איתור ידני');a.href=h.url;a.target='_blank';a.rel='noopener noreferrer'}
  else line.append(document.createTextNode(label));
 });
 line.append(document.createTextNode(')'));return line
}
function renderObservation(cell,group,evidence,agreement=false){
 const item=el(cell,'div','','mx-observation');
 if(agreement)el(item,'small','תואם לממצא','mx-good');
 else el(item,'b',group.value||'מידע חסר');
 const scope=[group.unit&&group.unit!=='m²'?group.unit:'',...group.scope.filter(Boolean)].filter(Boolean);
 if(scope.length)el(item,'small',scope.join(' · '));
 sourceRefs(item,evidence)
}
const drive=id=>/^[\w-]{10,150}$/.test(id)?'https://drive.google.com/open?id='+id:'';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const tabs={map:'מיקום',data:'נתוני העסקה',status:'סטטוס תכנוני (תב״ע)',plans:'שרטוטים ותוכניות',received:'חומרים שהתקבלו'};
const icons={map:'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM15 9a3 3 0 1 1-6 0a3 3 0 1 1 6 0',data:'M3 4H21V20H3ZM3 10H21M3 15H21M10 4V20',status:'M9 5H4V21H20V5H15M9 3H15V7H9ZM8 14L11 17L16 11',plans:'M3 3H21V21H3ZM3 12H10V3M10 9H15M16 21V13H21',received:'M3 7H21V20H3ZM3 7L7 3H17L21 7M9 12H15'};
let resume;
function bind(c){
 const {asset,sb,root,edit,admin}=c,p=asset.payload,i=p.intake||{},s=asset.authority?.summary||{};
 const space=root.querySelector('#mxSpace'),legacy=root.querySelector('#mxLegacy'),files=root.querySelector('#estateFiles');
 if(!space||!legacy||!files)return;
 const address=[p.street,p.house,p.city].filter(Boolean).join(' ')||asset.title;
 const known=()=>c.researchHistory().find(v=>N.validVersion(v,p,asset.rev))||null;
 const planState={},ui={el,button,link,more,stamp};
 let sourcePages=[],geo=known(),official=geo?.inspection,documents={docs:[],hits:[],pairs:[]},inventory=[],fieldSources={},documentComparisons=null,scanNote='',loaded=false,selected='',inflight=false,loading=0;
 if(geo?.documentHits)documents.hits=geo.documentHits;
 const verified=c.facts.map(x=>x.payload).filter(x=>window.EstateCore.grade(x)==='verified');
 let conflictGroups=[],decisionSerial=0,decisionsAvailable=false;
 const decisionPath='/api/estate/'+encodeURIComponent(asset.id)+'/field-conflicts';
 async function getDecisions(){
  const n=++decisionSerial;
  try{const res=await fetch(decisionPath,{credentials:'same-origin',cache:'no-store'});
   if(!res.ok)throw Error('not available');
   const data=await res.json();if(data.assetId!==asset.id||!Array.isArray(data.groups))throw Error('invalid');
   if(n===decisionSerial&&space.isConnected){conflictGroups=data.groups;decisionsAvailable=true;return true}
  }catch{if(n===decisionSerial){conflictGroups=[];decisionsAvailable=false}}
  return false
 }
 const serverGroup=r=>conflictGroups.find(g=>g.key===r.key&&E.decisionCoverage(r,g));
 const decisionFor=r=>{const g=r&&serverGroup(r),d=g?.decision;return g?.status==='resolved'&&d?.evidenceHash===g.evidenceHash&&g.observations.some(x=>x.id===d.observationId)?d:null};
 async function openDecision(r){
  if(!admin||!c.isCurrent())return;
  const dialog=el(space,'dialog','','mx-decision');dialog.dir='rtl';dialog.setAttribute('aria-label','הכרעה: '+r.label);
  const close=()=>{dialog.close?.();dialog.remove()};
  button(dialog,'סגירה',close,'btn');dialog.addEventListener('cancel',close,{once:true});
  el(dialog,'h2','פער לבדיקה · '+r.label);
  const content=el(dialog,'div'),message=el(dialog,'p','טוען ועדכון מקורות…');message.setAttribute('role','status');
  if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
  const render=async()=>{
   await getDecisions();if(!dialog.isConnected)return;
   content.replaceChildren();message.textContent='';
   const latest=E.rows({p,s,geo,official,verified,documents,fieldSources})[r.key];
   const group=latest&&serverGroup(latest),working=latest&&decisionFor(latest);
   el(content,'p','אין מוחקים נתונים שמקורם שונה. בחירת ערך תשמש הנחת עבודה בלבד, ואינה אישור רשמי. מקור חדש או גרסה חדשה עשויים לפתוח את הפער מחדש.');
   if(group?.proposal?.value&&group.proposal.reason)el(content,'p','המלצה מתועדת: '+group.proposal.value+' · '+group.proposal.reason,'mx-sub');
   else el(content,'p','אין בסיס מספיק להמלצה אוטומטית בין הערכים. בדקו את משמעותם ואת תאריך המקור.','mx-sub');
   if(!group){
    const current=latest?E.displayGroups(latest):[];
    for(const g of current){const box=el(content,'div','','mx-observation');el(box,'b',g.value||'מידע חסר');sourceRefs(box,[...g.found,...g.received])}
    message.textContent=decisionsAvailable?'מכלול המקורות טרם אומת בשרת. לא ניתן לשמור הכרעה עד שכל החלופות יאומתו.':'אין הרשאה או חיבור לנתוני ההכרעה. הפער נשאר פתוח.';
    return
   }
   const candidates=E.displayGroups({key:group.key,received:'',submitted:[],found:group.observations.map(x=>({...x,kind:undefined,version:x.semanticVersion,source:[x.source,x.name,x.ref,x.version&&'גרסת מקור '+x.version].filter(Boolean).join(' · '),at:x.sourceDate||x.modified,url:x.url||(/^[-\w]{10,150}$/.test(x.fileId||'')?'https://drive.google.com/file/d/'+x.fileId+'/view':''),confirmed:true}))});
   const options=[];
   for(const g of candidates){
    if(g.missing)continue;
    const box=el(content,'div','','mx-observation');el(box,'b',g.value);sourceRefs(box,g.found);
    const candidate=g.found[0];
    const choice=button(box,'אישור '+g.value+' כהנחת עבודה',async()=>{
     if(!c.isCurrent()){message.textContent='כרטיס הנכס השתנה. יש לרענן.';return}
     options.forEach(x=>x.disabled=true);message.textContent='שומר הכרעה מול הגרסה העדכנית…';
     try{
      const reply=await fetch(decisionPath,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:group.key,evidenceHash:group.evidenceHash,observationId:candidate.id})});
      if(reply.status===409){await render();message.textContent='המקורות השתנו. יש לבחור מחדש.';return}
      if(!reply.ok)throw Error('save');
      await getDecisions();
      const updated=decisionFor(latest);
      if(!updated||updated.observationId!==candidate.id)throw Error('not verified');
      overview();comparison();statusView();
      close()
     }catch{message.textContent='ההכרעה לא אומתה. הפער נשאר פתוח.';options.forEach(x=>x.disabled=false)}
    },'primary');options.push(choice);
   }
   if(working)el(content,'p','הוכרע ע״י ברוך: '+working.value+' · '+stamp(working.approvedAt)+' · הנחת עבודה בלבד','mx-good')
  };
  await render()
 }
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
  const resolved=E.rows({p,s,geo,official,verified,documents,fieldSources});
  for(const [key,label,value] of [
   ['source','מקור העסקה',[source,contact].filter(Boolean).join(' · ')],
   ['deal','מתווה העסקה',I.kinds[p.deal]],['price','מחיר מבוקש',p.price!==''&&p.price!=null?fmt(p.price)+' '+(p.currency==='ILS'?'₪':p.currency):'טרם נמסר'],
   ['location','זיהוי החלקה',[p.block&&'גוש '+p.block,p.parcel&&'חלקה '+p.parcel].filter(Boolean).join(' · ')] ,
   ['old','דירות קיימות',i.old],
   ['evacuate','בניינים לפינוי',i.evacuate],
   ['buildings','בניינים בסיום',i.buildings],
   ...['structure','year','oldFloors','plot','buildingFile','request','permitRef','permitUnits','total'].filter(k=>resolved[k].found.length||i[k]).map(k=>[k,E.tags[k],i[k]])
  ]){
   const r=resolved[key],best=r?.confirmed||r?.found[0]||r?.submitted[0];
   const decision=r&&decisionFor(r);
   const v=el(summary,'div');el(v,'small',label);el(v,'b',decision?decision.value:r?.conflict?'נתונים סותרים':value||best?.value||(geo?.recheck?'נדרש אימות נוסף':'טרם נמסר'));
   if(decision)el(v,'small','הוכרע ע״י ברוך · הנחת עבודה בלבד','mx-good');
   else if(r?.conflict){if(admin)button(v,'פער לבדיקה',()=>openDecision(r),'mx-conflict-btn');else el(v,'small','פער לבדיקה · מקורות בטבלת החקר','mx-conflict')}
   else if(best&&(!value||key==='location'&&best.value&&String(value).includes(best.value))){
    const group=E.displayGroups(r).find(g=>g.found.includes(best)||g.received.includes(best));
    sourceRefs(v,group?[...group.found,...group.received]:[best]);
   }else if(value&&value!=='טרם נמסר'){
    const supplied=key==='source'&&i.origin||key==='deal'&&i.deal||key==='price'&&i.price!=null||Object.hasOwn(i,key)&&i[key]!==''||key==='location'&&i.block&&i.parcel;
    el(v,'small',supplied?'(התקבל · קליטה)':'(מקור לא אומת · כרטיס הנכס)','mx-sub');
   }
  }
  const notes=el(base,'div','','mx-notes');
  for(const [label,v] of [['דרישות מיוחדות',p.terms],['מצב קיים',i.existing||s.building],['עבודות נדרשות',i.work]]){
   if(!v)continue;const n=el(notes,'div');el(n,'b',label);el(n,'span',v);
   el(n,'small',v===s.building?'(נוצר · תיק בניין · הוועדה המקומית'+(asset.authority?.checked_at?' · '+stamp(asset.authority.checked_at):'')+')':'(התקבל · קליטה)','mx-sub')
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
 const qa=root.querySelector('.eq');if(qa)advanced.append(qa);
 const report=root.querySelector('.er-reports');
 if(report){const box=more(data,'איסוף נוסף ודוחות לפי בחירה');box.append(report)}
 const photos=root.querySelector('.er-photos');if(photos)advanced.append(photos);
 const driveSection=more(data,'ניהול תיק הנכס וקבצים בדרייב');driveSection.append(files);
 function map(){
  if(panels.map.childNodes.length)return;
  const a=panels.map;el(a,'h2',address);
  const loc=[p.street,p.house,p.city].filter(Boolean).join(' ');
  if(loc)link(a,'פתיחה במפות גוגל (שולח כתובת בלחיצה בלבד)','https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(loc+(p.market==='IL'?', ישראל':'')));
  link(a,'איתור גוש וחלקה באתר מפ״י','https://www.gov.il/apps/mapi/parcel_address/parcel_address.html');
  el(a,'p','הסימון לפי כתובת. לזיהוי גבולות החלקה יש לבדוק את מפת המדידה.','mx-sub')
 }
 function comparison(){
  const claims=E.rows({p,s,official,geo,documents,verified,fieldSources});details.replaceChildren();
  const differences=Object.values(claims).filter(v=>v.conflict).length;
  el(details,'p',[geo?.date&&'בדיקת מפות '+geo.date,official?.at&&'רשויות '+stamp(official.at),asset.authority?.checked_at&&'מקורות בתיק '+stamp(asset.authority.checked_at),differences?differences+' פערים לבירור':''].filter(Boolean).join(' · ')||'לחצו על חקר כדי לבדוק את נתוני הנכס במקורות הזמינים.','mx-sub');
  if(geo?.recheck||E.current(p)){
   const count=Object.values(claims).filter(v=>v.key!=='people'&&v.found.length).length;
   el(details,'strong','נמצאו נתונים עבור '+count+' שדות · '+Object.values(claims).filter(v=>v.found.length&&!v.confirmed&&!v.conflict).length+' ממתינים לאימות');
  }
  if(geo?.sourceLabel)el(details,'p',geo.sourceLabel,'mx-sub');
  if(geo?.identityEvidence?.url)link(el(details,'div'),'בקשה עירונית '+geo.identityEvidence.request+' · תיק בניין '+geo.identityEvidence.buildingFile,geo.identityEvidence.url,geo.identityEvidence.source||"",true);
  if(geo?.reviewNotes?.length)el(details,'p',geo.reviewNotes.join(' · '),'mx-alert');
  if(geo?.reviewNotes?.length&&geo.reviewNotes.some(v=>v.includes('קודמת')))el(details,'small','יש לבדוק את מועד הבדיקה מול המקור','mx-alert');
  if(s.conclusion)el(details,'p',s.conclusion,'mx-alert');
  const local=geo?.municipal||E.current(p)?.municipal;
  if(local){
   el(details,'p','עיריית תל אביב יפו · '+stamp(local.at)+' · '+Object.keys(local.findings).length+' שדות במאגר העירוני','mx-sub');
   if(local.failed?.length)el(details,'p','מקורות שלא השיבו · '+local.failed.join(' · '),'mx-alert');
   if(local.permits?.length){
    const record=more(details,'בקשות והיתרים בכתובת · '+local.permits.length);
    for(const x of local.permits){
     link(el(record,'div'),[x.request&&'בקשה '+x.request,x.id&&'היתר '+x.id,x.status,x.date].filter(Boolean).join(' · '),x.url,x.source||'',true);
     el(record,'p',[x.kind,x.description].filter(Boolean).join(' · '));
    }
    el(record,'p','רישום בקשה או היתר אינו מעיד על ביצוע בפועל. יש לעיין בהיתר החתום ובתיק הבניין.');
   }
   if(local.plans?.length){
    const d=more(details,'תוכניות במפת העירייה · '+local.plans.length+' · לבדיקת תחולה');
    for(const x of local.plans)link(el(d,'div'),[x.number,x.name,x.status,x.scope].filter(Boolean).join(' · '),x.url,x.source||'',true);
   }
   if(local.checks?.length){
    const d=more(details,'שכבות שנבדקו במפה העירונית');
    for(const x of local.checks)link(el(d,'div'),x.label+' · '+x.count+' רשומות בנקודה או בכתובת',x.url,x.source||'',true);
   }
  }
  for(const x of N.portals(p,geo))link(el(details,'div'),x.title+' · בדיקה ידנית באתר הוועדה',x.url);
  const table=el(details,'table','','mx-compare'),head=el(el(table,'thead'),'tr'),body=el(table,'tbody');
  for(const h of ['נתון','ממצאי החקר','מידע שהתקבל'])el(head,'th',h).scope='col';
  const extraRows=[];
  for(const r of Object.values(claims)){
   if(r.key==='people')continue;
   if(!r.received&&!r.submitted.length&&!r.found.length&&!['block','parcel','buildingFile','plot','old','people','evacuate','buildings','total','returns','main','service','oldFloors','year'].includes(r.key))continue;
   const decision=decisionFor(r);const tr=el(body,'tr','',r.conflict&&!decision?'mx-diff':decision?'mx-resolved':'');const th=el(tr,'th',r.label);th.scope='row';
   if(!r.received&&!r.submitted.length&&!r.found.length&&['service','returns','evacuate','buildings'].includes(r.key)){tr.hidden=true;extraRows.push(tr)}
   if(decision){el(th,'small','הוכרע ע״י ברוך · '+decision.value+' · הנחת עבודה בלבד','mx-good');if(admin)button(th,'צפייה בהכרעה',()=>openDecision(r),'btn')}
   else if(r.conflict){el(th,'small','סתירה בין מקורות · אין ערך מוכרע','mx-conflict');if(admin)button(th,'פער לבדיקה',()=>openDecision(r),'mx-conflict-btn')}
   else if(r.match)el(th,'small','תואם','mx-good');
   const found=el(tr,'td'),received=el(tr,'td');
   for(const group of E.displayGroups(r)){
    if(group.found.length)renderObservation(found,group,group.found);
    if(group.received.length)renderObservation(received,group,group.received,!group.missing&&group.found.length>0);
   }
   if(!found.childNodes.length)el(found,'small',r.key==='total'?'נדרש אישור תכנוני':'חסר מקור ל'+r.label);
   if(!received.childNodes.length)el(received,'small','לא נמסר: '+r.label);
  }
  if(extraRows.length)button(details,'הצגת כל השדות',e=>{const show=extraRows[0].hidden;for(const row of extraRows)row.hidden=!show;e.currentTarget.textContent=show?'צמצום הטבלה':'הצגת כל השדות'});
  const savedRegister=E.current(p)?.register;
  if(savedRegister&&!geo?.crossCheck)el(details,'p','ממצאי הארכיון השמורים · '+stamp(savedRegister.at),'mx-sub');
  if(geo?.crossCheck){
    const x=geo.crossCheck,d=more(details,'הצלבה מארכיון גרסאות לעם · '+stamp(x.date));
    for(const t of x.notes)el(d,'p',t);link(d,'מקור הארכיון',x.url,'גרסאות לעם',true);
    for(const c of x.checks||[])link(el(d,'div'),c.label+(c.count!=null?' · '+c.count:''),c.url,c.source||'',true);
    if(x.issues?.length)el(d,'p','בדיקה חלקית · '+x.issues.join(' · '),'mx-alert');
    for(const v of x.plans||[])link(el(d,'div'),[v.number,v.name,v.status].filter(Boolean).join(' · '),v.url,v.source||'',true);
    for(const [k,label] of [['history','עסקאות בחלקה'],['nearby','עסקאות בסביבה'],['mapParcel','גובמאפ בחלקה'],['mapNearby','גובמאפ בסביבה']]){
     if(!x[k]?.length)continue;
     const sales=more(d,label+' · '+x[k].length);
     for(const v of x[k])el(sales,'p',[v.date,v.address||v.id,v.nature,v.area&&v.area+' מ״ר',fmt(v.amount)+' ₪',v.share&&fmt(v.share*100)+'%',v.check&&'פער במחיר לבדיקה'].filter(Boolean).join(' · '));
    }
    el(d,'small','נתוני עסקאות מהארכיון טעונים אימות ברשות המסים.');
  }
  if(p.market==='IL'){
   const authority=more(details,'כיסוי הבדיקה מול הוועדה המקומית');
   const localRows=(official?.rows||[]).filter(v=>v.label.includes('ועדה מקומית'));
   const names=(official?.rows||[]).filter(v=>['רשות מקומית','מרחב תכנון'].includes(v.label));
   for(const x of names)if(x.items?.length)el(authority,'p',x.label+' · '+x.items.join(' · '));
   el(authority,'p',geo?.municipal?.plans?.length?'התקבלו תוכניות מהמערכת העירונית. יש לבדוק את תחולתן על הבניין.':localRows.some(x=>x.state==='ok')?'התקבלו רשומות מהוועדה. יש לבדוק את המסמכים הרלוונטיים.':'טרם אומתה קבלה מלאה של נתוני הוועדה. בדיקה ארצית לבדה אינה אישור בנייה.');
   link(authority,'מידע תכנוני ופרטי ועדות התכנון','https://mavat.iplan.gov.il/');
   const tax=more(details,'בדיקת עסקאות ברשות המסים');
   el(tax,'p',[p.city,p.street,p.house,p.block&&'גוש '+p.block,p.parcel&&'חלקה '+p.parcel].filter(Boolean).join(' · '));
   link(tax,'פתיחת המאגר הרשמי','https://www.gov.il/he/service/real_estate_information');
   el(tax,'p','העסקאות בכרטיס מגיעות ממאגרים משניים. אין אישור ישיר לדיווח עסקה זו.');
  }
  const evidence=[['מבנים ותיק בניין',s.building,s.occupancySource,'ועדה מקומית'],['תוכניות חלות',s.planning,s.cityInfo,'דף מידע עירוני'],['זכויות בנייה',s.rights,s.baseRules,'תקנון תוכנית הבסיס'],['מגבלות למימוש',s.statusReason,s.zoningRules,'הוראות התוכנית'],['היתרים',s.permits,s.occupancySource,'תיק בניין'],['שטחים קיימים',s.history,s.approvedDrawing,'גיליון שטחים'],['תנאים לבירור',s.verification,s.zoningRules,'הוראות התוכנית']];
  for(const [title,txt,url,source] of evidence)if(txt){const n=more(details,title+' · '+source);el(n,'p',txt);link(n,'פתיחה במקור',url,source,true)}
  if(official?.rows?.length){
   const g=more(details,'בדיקות במאגרי הרשויות · '+stamp(official.at));
   for(const x of official.rows){const n=more(g,x.label+' · '+({ok:'נמצאו רשומות',empty:'ללא התאמות',partial:'חלקי',unavailable:'מקור לא זמין'}[x.state]||'לבדיקה'));
    for(const v of x.items||[])el(n,'p',v);link(n,'מקור הבדיקה',x.source)}
  }
  for(const x of official?.rows?.flatMap(r=>r.applications||[])||[]){
   const d=more(details,'בקשה '+x.id+' · '+[x.kind,x.date].filter(Boolean).join(' · '));
   for(const [k,title] of [['description','תיאור'],['requested','דירות מבוקשות'],['main','שטח עיקרי בבקשה'],['service','שטח שירות בבקשה']])if(x[k])el(d,'div',title+' · '+x[k]);
   link(d,'פרטי הבקשה בוועדה',x.url,x.source||'',true);
  }
  if(geo?.entries?.length){const g=more(details,'תוכניות במפת מינהל התכנון · נדרשת בדיקת תחולה');for(const v of geo.entries)link(el(g,'div'),[v.number,v.name,v.status].filter(Boolean).join(' · '),v.url)}
  el(details,'p','שטח חלקה אינו שטח מותר לבנייה. יש לאמת דירות קיימות מול מסמכי הבניין.','mx-sub');
 }
 function statusView(){
  window.EstatePlanning.paint(st,{p,s,geo,official,verified,documents,scanNote,fieldSources,decisionFor,openDecision:admin?openDecision:null},E,ui);
 }
 function drawings(){
  window.EstatePlanList.paint(plansList,{s,geo,official,inventory,visuals:c.visuals,E,edit,loaded,sb,asset,comparisons:documentComparisons,note:scanNote,refresh:edit?()=>loadDrive(true):null,saveSheet:c.saveSheet,state:planState,add:()=>c.go('addVisual',asset.id),render:c.renderPlan},ui);
 }
 function receivedMaterials(){
  const host=panels.received,P=window.MatrixProvenance;host.replaceChildren();
  el(host,'h2','חומרים שהתקבלו');
  if(admin&&edit){const refresh=button(host,'סיווג לפי טקסט מסמכים קיים',async e=>{
   if(!confirm('לעדכן את אינדקס המסמכים לפי הטקסט שכבר נשמר? לא יורדו או ייווצרו קבצים.'))return;
   const b=e.currentTarget;b.disabled=true;
   const status=el(host,'p','בודק טקסט קיים…');status.role='status';
   try{const r=await fetch('/api/estate/'+encodeURIComponent(asset.id)+'/document-index',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},redirect:'error',cache:'no-store',body:JSON.stringify({confirm:true})});const d=await r.json();if(!r.ok)throw Error(d.error||'הסיווג נכשל');await loadDrive(false);el(host,'p','סווגו '+d.classified+' מתוך '+d.registered+' לפי טקסט קיים; '+d.unclassified+' טרם סווגו.','mx-sub')}catch(err){status.textContent=err.message}finally{b.disabled=false}
  },'btn')}

  const files=P.materials(inventory);
  for(const [status,heading] of [['התקבל','חומרים שהתקבלו'],['מקור לא אומת','חומרים בתיק · מקור ראשוני טרם אותר']]){
   const matching=files.filter(f=>P.detail(f).status===status);
   if(!matching.length)continue;
   el(host,'h3',heading+' · '+matching.length);
   for(const f of matching){
    const fileId=P.documentFileId(f),url=window.EstatePlanList.driveView(fileId);if(!url)continue;
    const a=el(host,'a','','mx-document');a.href=url;a.target='_blank';a.rel='noopener noreferrer';
    const info=el(a,'span');el(info,'b',f.name+' ('+P.classification(f)+')');
    const metadata=f.contentClassification;
    el(info,'small',P.fileLabel(f)+(metadata?.verified===true&&metadata.source?' · '+metadata.source:'')+(metadata?.verified===true&&stamp(metadata.checkedAt)?' · '+stamp(metadata.checkedAt):''));
    el(a,'span',stamp(f.modified)||'ללא תאריך בקובץ');el(a,'b',fileId!==f.id?'פתיחת עותק מאומת ↗':'פתיחת הקובץ הרשום בדרייב ↗');
   }
  }
  if(!files.length)el(host,'p',loaded?'לא נמצאו חומרים רשומים שהתקבלו או שמקורם טרם אומת.':'טוען רשימת קבצים…');
 }
 function paint(){overview();comparison();statusView();drawings();receivedMaterials()}
 if(admin)sb.from('estate_deal_files').select('inventory,field_sources').eq('asset_id',asset.id).maybeSingle().then(r=>{
  if(space.isConnected&&!loaded&&r.data&&!r.error){fieldSources=window.MatrixProvenance.fieldEvidence(r.data,p);overview();comparison();statusView()}
 }).catch(()=>{});
 if(admin)getDecisions().then(()=>{if(space.isConnected){overview();comparison();statusView()}});
 function activate(key,user){
  const close=user&&selected===key;selected=close?'':key;
  for(const [id,b] of Object.entries(buttons)){
   panels[id].hidden=selected!==id;b.setAttribute('aria-expanded',String(selected===id));
  }
  base.hidden=!!selected;controls.hidden=!!selected;message.hidden=['plans','map','received'].includes(selected);
  if(selected)legacy.hidden=true;
  if(!selected)return;
  if(key==='map')map();
  if(user&&['plans','received'].includes(key)&&edit&&!inflight)loadDrive(false);
  else if(user&&key==='status'&&edit&&!inflight)research(true);
  else if(key!=='map'&&edit&&!inflight&&!loaded)loadDrive(false);
  if(!edit&&!loaded){scanNote='בדיקת תיק פרטי דורשת הרשאת עריכה.';loaded=true;statusView();drawings();receivedMaterials()}
  if(user)nav.scrollIntoView({block:'start'});
 }
 async function loadDrive(force){
  const id=++loading;
  const read=async()=>{
   const r=await sb.from('estate_deal_files').select('inventory,issue,last_scan,document_comparisons,field_sources').eq('asset_id',asset.id).maybeSingle();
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
   inventory=data.inventory||[];fieldSources=window.MatrixProvenance.fieldEvidence(data,p);documentComparisons=data.document_comparisons||null;drawings();receivedMaterials();
   const sources=[];
   for(let from=0;from<500;from+=10){
    const res=await sb.from('estate_sources').select('file_id,modified,passages').eq('asset_id',asset.id).eq('active',true).order('file_id').range(from,from+9);
    if(res.error||!res.data)throw Error();
    sources.push(...res.data);if(res.data.length<10)break
   }
   if(id!==loading||!space.isConnected)return;
   inventory=data.inventory||[];fieldSources=window.MatrixProvenance.fieldEvidence(data,p);documentComparisons=data.document_comparisons||null;sourcePages=sources;documents=E.scan(p,inventory,sources,s);space.dataset.scanned=data.last_scan||'';loaded=true;
   scanNote=(data.issue||!data.last_scan||force&&data.last_scan===old&&Date.now()-Date.parse(old)>45000?'הסריקה העדכנית לא אומתה. מוצג המידע הזמין. ':'')+'Google Drive · '+(stamp(data.last_scan)||'ממתין לסריקה');
  }catch{if(id!==loading)return;scanNote='אין אישור לסריקה עדכנית של תיק הנכס. נדרשת בדיקה חוזרת.'}
  if(space.isConnected){paint();if(admin)getDecisions().then(()=>{if(space.isConnected){overview();comparison();statusView()}})}
 }
 async function research(deep){
  if(inflight)return;
  if(!c.canWrite()){message.textContent='שמרו תחילה את השינויים בכרטיס והפעילו שוב את הבדיקה.';return}
  inflight=true;runBtn.disabled=true;runBtn.textContent='החקר מתבצע…';
  const priorGeo=known();
  const notes=[],say=t=>{message.textContent=t};const rev=asset.rev;
  const fresh=()=>space.isConnected&&c.isCurrent()&&rev===asset.rev;
  try{
   say(deep?'סורק את תיק הנכס ובודק במקביל את החלקה מול הרשויות…':'מאתר גוש וחלקה ובודק מסמכי תכנון…');
   const driveCheck=loadDrive(true);
   const g=await window.EstateResearch.saved(asset).catch(()=>({state:'unavailable',entries:[],issues:['maps']}));
   if(!fresh()||g.state==='stale'){say('הכרטיס השתנה. יש לרענן ולבדוק מחדש.');return}
   if(asset.authorityConflict||['conflict','ambiguous','address'].includes(g.state)){
    say('הזיהוי אינו חד משמעי. בדקו את הכתובת, הגוש והחלקה. השדות לא שונו.');return
   }
   if(g.state==='foreign'){say('נדרש מקור מקומי מחוץ לישראל. לא בוצעה שליחת כתובת.');return}
   if(g.state==='review'&&g.cad){
    geo={...g,addressKey:N.addressKey(p),date:c.today(),revision:rev,recheck:new Date().toISOString()};
    official=null;
    if(g.reviewNotes?.length)notes.push(...g.reviewNotes);
    if(g.issues?.length)notes.push('חלק משכבות המפה לא השיבו');
    if(!p.block||!p.parcel){
     await c.save('research',asset.title,geo,asset.id);
     say('נמצאה חלקה '+g.cad.block+'/'+g.cad.parcel+' · יש לאמת ולהזין ידנית בכרטיס לפני בדיקת רשויות. השדות לא שונו.');paint();return
    }
   }else{say('מקור המפות לא השיב. לא שונו שדות ולא נשמר ניחוש.');return}
   if(!p.block||!p.parcel){say('הזיהוי עדיין בבדיקה. עיינו במסמכים בסטטוס ובאיתור החלקה לפי הכתובת במיקום. לא נשמר ניחוש.');return}
   if(!fresh()){say('הכרטיס השתנה במהלך החקר. כדי למנוע דריסה יש לשמור ולבדוק מחדש.');return}
   paint();
   say('בודק תוכניות, בעלות, מגבלות ותיק בניין לפי החלקה…');
   const lookup=await Promise.allSettled([window.EstateOfficial.lookup(sb,asset),window.MatrixRegistryLookup(asset.id,[0,1,2,3,4,5,6,7])]);
   if(!fresh()){say('הכרטיס השתנה במהלך החקר. כדי למנוע דריסה יש לשמור ולבדוק מחדש.');return}
   if(lookup.some(x=>['mismatch','identity'].includes(x.reason?.message))){say('חוסר התאמה בזיהוי החלקה במקור חיצוני. יש לרענן ולבדוק מול הוועדה.');return}
   const current=lookup[0].value,registry=lookup[1].value;
   if(!current){
    official=priorGeo?.inspection;
    notes.push('אין תשובה עדכנית מהשירות הממשלתי'+(official?' · מוצגת בדיקה מיום '+stamp(official.at):''));
   }else{
    official=current;
    const entry=current.rows.find(r=>r.buildings?.length);
    if((entry?.state==='ok'||entry?.applications?.some(a=>a.file===entry.buildings?.[0]))&&entry.buildings.length===1&&!p.buildingFile)notes.push('נמצא תיק בניין '+entry.buildings[0]+' · יש לאמת ולהזין בכרטיס ידנית');
    if(entry?.buildings.length>1)notes.push('יש לזהות את הבניין המתאים מבין כמה תיקים');
    if(current.rows.some(x=>['partial','unavailable'].includes(x.state)))notes.push('חלק מבדיקות הרשויות דורשות השלמה');
   }
   if(!registry)notes.push('מאגר הארכיון לא השיב. נתונים קודמים מוצגים עם מועד הבדיקה');
   if(registry?.issues?.length)notes.push('חלק ממאגרי הארכיון לא השיבו');
   await driveCheck;
   if(loaded)documents=E.scan(p,inventory,sourcePages,s);else if(priorGeo?.documentHits)documents.hits=priorGeo.documentHits;
   if(!loaded||scanNote.includes('לא אומתה'))notes.push(scanNote);
   if(!fresh()){say('הכרטיס השתנה במהלך החקר. כדי למנוע דריסה יש לשמור ולבדוק מחדש.');return}
   const snapshot={...(geo||{state:'unavailable',entries:[],issues:['maps']}),revision:rev,date:g?.cad?c.today():geo?.date||'',inspection:official,recheck:new Date().toISOString(),reviewNotes:notes.slice()};
   if(registry)snapshot.crossCheck={...registry,url:registry.parcelUrl,date:registry.at};
   else if(priorGeo?.crossCheck)snapshot.crossCheck=priorGeo.crossCheck;
   snapshot.addressKey=N.addressKey(p);
   snapshot.documentHits=documents.hits;
   snapshot.driveScan=space.dataset.scanned||null;
   if(current)N.matchProjects(current,snapshot);
   say('שומר את ממצאי החקר ובודק שהתקבלו בכרטיס…');
   await N.persist(snapshot,async payload=>{
    if(!fresh())throw Error('changed');
    return c.save('research',asset.title,payload,asset.id);
   });
   geo=snapshot;notes.push('ממצאי החקר נשמרו בכרטיס');
   if(!fresh()){say('הכרטיס השתנה במהלך החקר. כדי למנוע דריסה יש לשמור ולבדוק מחדש.');return}
   if(admin){
    const request_id=crypto.randomUUID();
    const r=await sb.rpc('queue_estate_package',{deal:asset.id,revision:rev,request_id,picked:[],checks:[0,1,2,3,4,5,6,7,8]});
    notes.push(!r.error&&r.data===request_id?'איסוף מסמכים בלבד ממשיך ברקע':'קליטת איסוף המסמכים לא אומתה. בדקו אם כבר מתבצע איסוף');
    files.dispatchEvent(new Event('mxRefresh'));
   }else notes.push('איסוף נוסף לדרייב דורש מנהל');
   say(notes.join(' · '));paint()
  }catch{say('לא ניתן לאמת את שמירת כל הממצאים. יש לרענן את הכרטיס ולבדוק שוב.')}
  finally{
   inflight=false;runBtn.disabled=!edit;runBtn.textContent='חקר';

  }
 }
 files.addEventListener('driveSnapshot',e=>{
  const f=e.detail?.f;
  if(!f?.inventory||inflight)return;
  if(!loaded&&selected!=='status'){inventory=f.inventory;documentComparisons=f.document_comparisons||null;drawings();receivedMaterials()}
  if(loaded&&f.last_scan&&f.last_scan!==space.dataset.scanned){space.dataset.scanned=f.last_scan;loadDrive(false)}
 });
 const pending=resume?.id===asset.id?resume:null;resume=null;
 paint();if(edit&&!pending&&!c.auto)loadDrive(false);if(pending?.notice)message.textContent=pending.notice;
 if(pending||c.auto){activate(pending?.key||'plans',false);nav.scrollIntoView({block:'start'})}
}
window.EstateWorkspace={bind,resume(id,key){if(resume?.id!==id)resume={id,key}}};
})();

