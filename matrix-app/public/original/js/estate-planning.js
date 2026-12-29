(function(root){
'use strict';
const fields={
 developer:/^(?:שם (?:ה)?יזם|יזם הפרויקט|היזם|חברה יזמית|יזם)\s*[:=|]\s*(.{2,115})$/,
 agreement:/^(?:סטטוס (?:הסכם|חתימות)|הסכם (?:יזם|פינוי בינוי|התחדשות עירונית)|חתימות בעלי (?:הזכויות|הדירות))\s*[:=|]\s*(.{2,110})$/,
 reported:/^(?:דיווח לרשות המסים|דיווח למיסוי מקרקעין|דיווח עסקה|סטטוס דיווח)\s*[:=|]\s*(.{2,105})$/,
 approval:/^(?:סטטוס התחדשות עירונית|סטטוס תב[״"]?ע|שלב תכנוני|סטטוס תכנית|סטטוס תוכנית|הכרזה על מתחם)\s*[:=|]\s*(.{2,115})$/,
 permitStatus:/^(?:סטטוס היתר|מצב היתר|היתר בנייה|היתר בניה)\s*[:=|]\s*(.{1,110})$/,
 permitted:/^(?:(?:סה[״"]?כ|מספר) )?(?:דירות מאושרות בבניין|יחידות דיור מאושרות בבניין|דירות בהיתר לבניין|יח[״"]ד מאושרות לבניין)\s*[:=|]\s*(\d{1,5})$/,
 allowedArea:/^(?:שטח בנייה מאושר לבניין|שטח בניה מאושר לבניין|שטח עיקרי מאושר בבניין)\s*[:=|]\s*(\d+(?:\.\d+)?)\s*(?:מ[״"]?ר)?$/,
 developerUnits:/^(?:דירות יזם|דירות ליזם|דירות למכירה ליזם)\s*[:=|]\s*(\d{1,5})$/
};
function extract(raw,part){
 const line=String(raw).replace(/[\u200e\u200f]/g,'').replace(/\s+/g,' ').trim();
 if(line.length>250)return;
 for(const [key,r] of Object.entries(fields)){
  const m=line.match(r);
  if(m&&!/^(?:טרם נבדק|לבדיקה|לא ידוע|אין מידע|[_?. ]+)$/.test(m[1]))return {key,value:m[1],part};
 }
}
function status(ctx,E){
 const {geo,official,s={},documents,p}=ctx,claims=E.rows(ctx),m=geo?.municipal||E.current(p)?.municipal;
 const registry=geo?.crossCheck,records=official?.renewal?.records||[];
 const evidence=k=>(documents?.hits||[]).filter(v=>v.key===k);
 const row=(key,title,unknown)=>{const r=claims[key],list=r?[...r.found,...r.submitted]:evidence(key);
  if(r?.received!==''&&r?.received!=null)list.push({value:String(r.received),source:'מידע שהתקבל · קליטה'});
  const groups=E.displayGroups(r||{key,found:list,submitted:[],received:''});
  const meaningful=groups.filter(g=>!g.missing),conflict=meaningful.length>1;
  return {key,title,list,groups,unknown,conflict,claim:r,decision:r&&ctx.decisionFor?.(r),one:!conflict&&meaningful.length===1?meaningful[0].value:null};
 };
 const old=row('old','דירות קיימות','נדרש היתר קיים או תיעוד של הבית המשותף');
 const total=row('total','דירות מוצעות בסיום','לא נמצאה הצעה מזוהה לבניין');
 const units=row('permitUnits','דירות ברישום ההיתר','אין מספר מאומת מתוך היתר לבניין');
 const approval=row('approval','אישור התחדשות לבניין','לא אומתה החלטה לבניין');
 const permit=row('permitRef','מספר היתר','לא אותר היתר מזוהה');
 const stage=row('stage','שלב הרישוי בעירייה','מצב ההיתר טרם אומת');
 const developer=row('developer','יזם ושם החברה','זהות היזם לא אומתה');
 const agreement=row('agreement','חתימה מול בעלי הדירות','אין אסמכתה מספקת למצב החתימות');
 const reported=row('reported','דיווח לרשות המסים','נדרשת אסמכתת דיווח לעסקה');
 const permitted=row('permitted','דירות מאושרות לפי מסמך לבניין','מספר מאושר במסמך חתום טרם אומת');
 const area=row('allowedArea','שטח מאושר לבניין במ״ר','נדרשת טבלת שטחים מאושרת');
 const returns=row('returns','דירות תמורה','נדרש הסכם תמורות');
 const developerUnits=row('developerUnits','דירות ליזם לפי הסכם','החלוקה ליזם טרם אומתה');
 const rows=[approval,old,permitted,units,total,area,permit,stage,developer,agreement,reported,returns,developerUnits];
 for(const [k,title] of [['request','בקשה להיתר'],['permitStatus','מצב היתר במסמך'],['permitDate','מועד ההיתר'],['expires','תוקף רשום'],['start','תחילת עבודה רשומה'],['siteStage','שלב ביצוע'],['newFloors','קומות מגורים בבקשה'],['preserve','שימור'],['danger','מבנה מסוכן']]){
  const r=row(k,title,'');if(r.list.length)rows.push(r);
 }
 const cadastralProblem=official?.rows?.some(x=>x.changedParcels);
 const conflict=rows.some(r=>r.conflict)||!!(permitted.one&&units.one&&+permitted.one!==+units.one);
 const allowed=units.one&&units.list.some(v=>v.confirmed)&&permit.list.some(v=>v.confirmed);
 const isNew=allowed&&m?.findings?.total?.value===units.one&&m.findings.permitRef?.value===permit.one;
 const delta=!cadastralProblem&&!conflict&&isNew&&old.one&&+old.one>0?+units.one-Number(old.one):null;
 const plans=[...(m?.plans||[]),...(registry?.plans||[]),...(geo?.entries||[])].filter(v=>/פינוי.?בינוי|התחדשות עירונית|הריסה ובני|תמ["״]?א\s*38|בינוי.?פינוי/.test(v.name));
 const knownProject=developer.list.length||agreement.list.length||isNew;
 let title='חסר בסיס להחלטה',next='יש לאמת את התוכנית החלה ואת מספר הדירות המאושר לבניין לפני בדיקה כלכלית.';
 if(plans.length||records.length||registry?.complexes?.length||approval.list.length){
  title='יש בסיס להמשך בירור תכנוני';next='בדקו את גבול המתחם, השלב המחייב והקצאת הזכויות למגרש.';
 }
 if(knownProject){
  title='יש לבדוק התחייבויות קיימות לפני קידום עסקה';
  next='בדקו יזם, הסכם בתוקף, היקף החתימות ומי מוסמך להציע את העסקה.';
 }
 if(isNew){
  approval.unknown='נמצא רישום היתר לבנייה חדשה במסלול תמ״א. הכרזה על פינוי בינוי נבדקת בנפרד.';
  if(delta!==null&&delta<=0)next='אין תוספת דירות לפי ההשוואה הנוכחית. נדרש בירור זכויות נוסף.';
 }
 if(cadastralProblem){
  title='נדרשת התאמה של חלקת המקור';next='הוועדה מציגה חלוקה מחדש או כמה חלקות מקור. יש לאמת את המגרש לפני חישוב זכויות.';
 }
 if(conflict){title='יש סתירה שצריך ליישב';next='בדקו את השורות המסומנות מול ההיתר והמסמכים החתומים לפני הסתמכות על המספרים.'}
 if(p.renewal?.checked&&p.renewal.mode===p.subtype&&p.renewal.rights&&p.renewal.plan){
  const x=p.renewal;
  if(x.limit)rows.push({title:'תקרה שנבדקה בתחשיב',list:[{value:x.limit,source:x.plan+' · '+x.rights+' · בדיקה פנימית'}]});
 }
 return {rows,title,next,plans,records,delta,old,units,total,isNew,conflict};
}
function paint(host,ctx,E,ui){
 const {el,link,more,stamp}=ui,{geo,official,s,scanNote}=ctx;
 const model=status(ctx,E),registry=geo?.crossCheck;
 host.replaceChildren();
 const ribbon=el(host,'div','','mx-verdict');
 el(ribbon,'small','בדיקת היתכנות תכנונית'+(geo?.recheck?' · '+stamp(geo.recheck):''));
 el(ribbon,'h2',model.title);el(ribbon,'div',model.next);
 const top=el(host,'div','','mx-kpis');
 for(const [name,value] of [['דירות קיימות',model.old.one],['דירות ברישום ההיתר',model.units.one],['תוספת לפי הרישום',model.delta]]){
  const b=el(top,'div');el(b,'small',name);el(b,'b',value==null?'דרוש אימות':String(value));
 }
 if(model.delta!==null)el(host,'p','הפרש ראשוני בין הדירות הרשומות בהיתר ובמצב הקיים. מספר הדירות למכירה תלוי בהסכמי התמורה.','mx-sub');
 const table=el(host,'table','','mx-compare mx-status'),header=el(el(table,'thead'),'tr'),body=el(table,'tbody');
 for(const title of ['בדיקה','ממצא ומקור'])el(header,'th',title).scope='col';
 for(const r of model.rows){
  const tr=el(body,'tr','',r.conflict&&!r.decision?'mx-diff':r.decision?'mx-resolved':'');const th=el(tr,'th',r.title);th.scope='row';
  if(r.decision)el(th,'small','הוכרע ע״י ברוך · '+r.decision.value+' · הנחת עבודה בלבד','mx-good');
  else if(r.conflict){el(th,'small','סתירה בין מקורות · אין ערך מוכרע','mx-conflict');if(r.claim&&ctx.openDecision){const b=el(th,'button','פער לבדיקה','mx-conflict-btn');b.type='button';b.onclick=()=>ctx.openDecision(r.claim)}}
  const cell=el(tr,'td');
  if(!r.list.length)el(cell,'span',r.unknown,'mx-sub');
  for(const group of r.groups||E.displayGroups({key:r.key||r.title,found:r.list,submitted:[],received:''})){
   const item=el(cell,'div','','mx-observation');el(item,'b',group.value||'מידע חסר');
   const scope=[group.unit&&group.unit!=='m²'?group.unit:'',...group.scope.filter(Boolean)].filter(Boolean);if(scope.length)el(item,'small',scope.join(' · '));
   const sources=el(item,'small','','mx-evidence-sources');sources.append(document.createTextNode('('));
   [...group.found,...group.received].forEach((x,n)=>{
    if(n)sources.append(document.createTextNode(' · '));
    const label=[x.source||'מקור ראשוני טרם אותר',stamp(x.at),x.confirmed?'':'טעון אימות'].filter(Boolean).join(' | ');
    const direct=root.MatrixProvenance?.direct(x.url);
    if(direct)link(sources,label,direct);else if(root.MatrixProvenance?.authority(x.url))link(sources,label+' · איתור ידני',x.url);else sources.append(document.createTextNode(label));
   });sources.append(document.createTextNode(')'));
  }
 }
 if(s?.conclusion||s?.rights||s?.statusReason||s?.permits){
  el(host,'h3','זכויות ומגבלות שנבדקו בכרטיס');
  for(const [txt,url] of [[s.conclusion,s.cityInfo],[s.rights,s.baseRules],[s.statusReason,s.zoningRules],[s.permits,s.occupancySource]])if(txt){el(host,'p',txt);if(url)link(host,'מקור הבדיקה',url)}
 }
 el(host,'h3','תוכניות ומתחמי התחדשות');
 if(!model.records.length&&!model.plans.length&&!registry?.complexes?.length)el(host,'p','לא אומתה התאמה למתחם במקורות שנבדקו. הדבר אינו שולל אפשרות להתחדשות.','mx-sub');
 for(const x of model.records){
  const h=more(host,[x.ShemMitcham,x.MisparTochnit,x.Status].filter(Boolean).join(' · '));h.open=true;
  el(h,'b','הנתונים מתייחסים למתחם כולו. יש לאמת את גבולותיו ואת השיוך לבניין.');
  for(const [k,label] of Object.entries({Maslul:'מסלול',TaarichHachraza:'הכרזה',ShnatMatanTokef:'שנת מתן תוקף',YachadKayam:'דירות קיימות במתחם',YachadMutza:'דירות מוצעות במתחם',SachHeterim:'נתון היתרים במאגר',Bebitzua:'בביצוע לפי המאגר'}))if(x[k])el(h,'div',label+' · '+x[k]);
  link(h,'הרשות הממשלתית להתחדשות עירונית',official.renewal.source);if(x.planUrl)link(h,'מסמכי התוכנית',x.planUrl);
 }
 if(registry?.complexes?.length){
  link(host,'שכבת מתחמי התחדשות · '+registry.complexes.length+' התאמות במפה לבדיקה',registry.complexSource);
  for(const v of registry.complexes)if(v.length)el(host,'p',v.join(' · '));
 }
 const seen=new Set();
 for(const x of model.plans){if(seen.has(x.number))continue;seen.add(x.number);link(el(host,'div'),[x.number,x.name,x.status,'תחולה לבדיקה'].filter(Boolean).join(' · '),x.url)}
 for(const x of [...(geo?.municipal?.permits||[]),...(registry?.jerusalem||[])]){
  const panel=more(host,['בקשה',x.request,x.status,x.date].filter(Boolean).join(' · '));
  el(panel,'p',[x.kind,x.description].filter(Boolean).join(' · '));link(panel,'מקור רישוי',x.url);
 }
 for(const line of official?.rows||[]){
  if(line.changedParcels)link(el(host,'p'),'רישום חלקות בוועדה · '+line.items[0],line.source);
  for(const r of line.applications||[]){
   const title=['בקשה '+r.id,r.kind,r.date,r.requested&&r.requested+' דירות מבוקשות'].filter(Boolean).join(' · ');
   link(el(host,'div'),title,r.url);
  }
 }
 const plans=official?.rows?.find(x=>x.label.includes('תוכניות בתוקף')&&!x.changedParcels&&x.items?.length);
 if(plans)link(el(host,'p'),'תוכניות בתוקף לפי הוועדה · '+plans.items.join(' · '),plans.source);
 const portals=root.EstateNation.portals(ctx.p,geo);
 if(portals.length){
  el(host,'p','אימות באתר הוועדה דורש פתיחה ידנית.','mx-alert');
  for(const x of portals)link(host,x.title,x.url);
 }else if(!official?.site&&!geo?.municipal&&!registry?.jerusalem?.length)link(host,'אימות מול הוועדה המקומית · לא התקבל תיק ישיר','https://www.gov.il/he/pages/contact_committee_institution');
 for(const t of geo?.reviewNotes||[])el(host,'small',t,'mx-sub');
 if(scanNote)el(host,'p',scanNote,'mx-sub');
}
const api={extract,status,paint};
if(typeof module!=='undefined')module.exports=api;else root.EstatePlanning=api;
})(globalThis);
