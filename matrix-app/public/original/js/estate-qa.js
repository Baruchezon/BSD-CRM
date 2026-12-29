(function(scope){
'use strict';
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\u0591-\u05c7"׳״'’]/g,'').replace(/[^\p{L}\d.]+/gu,' ').trim();
const stop=new Set('כמה איך איפה האם יכול יש מה זה הוא היא לי את של על לגבי מדובר או אפשר לפי פה כאן תן תגיד בבקשה הנכס נכס נמצא נמצאת איזה איזו איזהו אני רוצה לדעת ובאיזה המספר מספר מהו מהי מהם'.split(' '));
function words(q){
 const tokens=norm(q).split(' ').filter(w=>w.length>1&&!stop.has(w));
 const extra=tokens.flatMap(w=>[w.replace(/^[ובלמהכ]?ה?(?=.{3})/,''),w.replace(/(ים|ות)$/,'')]);
 return [...new Set([...tokens,...extra])].filter(w=>w.length>1&&!stop.has(w)).slice(0,12);
}
const url=id=>'https://drive.google.com/file/d/'+encodeURIComponent(id)+'/view';
const n=x=>Number(x).toLocaleString('he-IL',{maximumFractionDigits:2});
const ord=['קרקע','ראשונה','שנייה','שלישית','רביעית','חמישית','שישית','שביעית','שמינית','תשיעית','עשירית'];
function answer(input,{sources=[],facts=[],asset={},visuals=[],hits=[],inventory=[]},last={}){
 const q=norm(input),p=asset.payload||{},out=[],refs=[],ctx={};
 const add=s=>{if(s&&!out.includes(s))out.push(s)};
 function ref(label,link){
   if(label&&!refs.some(x=>x.label===label&&x.link===link))refs.push({label,link});
 }
 const authority=asset.authority,checked=authority?.summary;
 if(checked&&!asset.authorityConflict&&!asset.authorityOffline&&
   ['city','street','house','market'].every(k=>p[k]&&p[k]===authority.inputs?.[k])&&
   ['block','parcel','lot','buildingFile'].every(k=>!p[k]||!checked[k]||String(p[k])===String(checked[k]))&&
   /זכויות|תבע|לבנות|להקים|מותר לבנ|צפיפות|תכסית|הפקע|שטח הבני|כמה דירות אפשר|יחידות דיור מותר|מספר דירות מותר|רוחב הדרך/.test(q)&&checked.rights){
   for(const text of [checked.conclusion,checked.statusReason,checked.rights,checked.footprint,checked.conditions])add(text);
   if(/מרפס|מרתף|שירות|חניה|חניו|מועדון/.test(q))add(checked.serviceArea);
   if(/תחולה|תנאי|תמא|צפיפות|תבע/.test(q))add(checked.verification);
   if(/מטרו|הפקע|גבול|ציבור/.test(q))add(checked.metro);
   if(/היתר|אישור|אכלוס/.test(q))add(checked.permits);
   if(checked.history&&/קיים|קיימת|נוצל|יתרה|נותר/.test(q))add(checked.history);
   for(const [key,label] of [['cityInfo','מידע מהעירייה'],['zoningRules','הוראות התוכנית'],['baseRules','תקנון תוכנית הבסיס'],['approvedDrawing','טבלת השטחים המאושרת'],['occupancySource','טופס 4'],['serviceRules','שטחי שירות ומרפסות'],['planningMap','מפת התחולה']]){
    if(/^https:\/\/(?:handasi\.complot\.co\.il|archive\.gis-net\.co\.il)\//.test(checked[key]))ref(label,checked[key]);
   }
   ref('נתוני הכרטיס שנבדקו ביום '+new Date(authority.checked_at).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'}));
   return {out,refs,ctx,excerpts:[]};
 }
 if(p.type==='renewal'){
  const i=p.intake||{};
  const survey=scope.EstateFindings?.current(p);
  const keys=/כמה דירות קיימות|מספר דירות קיימות|כמה יחידות קיימות|כמה דירות יש/.test(q)?['old']:
    /כמה קומות|מספר הקומות/.test(q)?['oldFloors','floorMax','newFloors']:
    /שנת בנייה|שנת בניה|מתי נבנה/.test(q)?['year']:
    /היתר|כמה דירות אפשר|מה מותר לבנות|תיק בניין/.test(q)?['buildingFile','permitRef','permitDate','stage','permitUnits','expires']:[];
  for(const k of keys)for(const h of [survey?.municipal?.findings?.[k],survey?.register?.findings?.[k]])if(h){
   add(scope.EstateFindings.tags[k]+' · '+h.value+(h.confirmed?'':' · טעון אימות'));ref(h.source,h.url);
  }
  if(keys.includes('permitUnits')&&out.length)add('לבדיקת זכויות נוספות יש לבדוק את התוכניות וההיתר החתום.');
  if(/כמה דיירים|מספר דיירים|כמה אנשים|כמה מתגוררים/.test(q)){
   if(i.people)add('דיירים לפי מביא העסקה · '+i.people+' (מידע שהתקבל)');
   add('מספר הדיירים בפועל דורש רשימת אכלוס עדכנית. מספר דירות או תתי חלקות אינו מספיק לקביעתו.');
  }else if(/כמה דירות קיימות|מספר דירות קיימות|כמה יחידות קיימות/.test(q)){
   if(i.old)add('דירות קיימות לפי מביא העסקה · '+i.old+' (מידע שהתקבל)');
   if(checked?.existingUnits&&!asset.authorityConflict&&!asset.authorityOffline){
    add('דירות לפי התיעוד בתיק הבניין · '+checked.existingUnits.value);ref(checked.existingUnits.source,checked.existingUnits.url);
    if(i.old&&+i.old!==+checked.existingUnits.value)add('קיים פער. יש להשוות להיתר ולמצב בפועל.');
   }
  }else if(/בינוי פינוי|מה ההבדל בין פינוי/.test(q)){
   add('בפינוי בינוי מפנים תחילה את המבנה הקיים. בבינוי פינוי בודקים אפשרות לבנות תחילה ולפנות את הדיירים ישירות לדירות החדשות. יש לבחון שטח זמין, שלביות, היתרים, בטוחות והסכמים בפועל.');
   ref('הרשות הממשלתית להתחדשות עירונית','https://www.gov.il/he/pages/madrich_pinuy_binuy');
  }else if(/מה חסר לבדיק|איך בודקים פינוי|מה בודקים בפינוי|שלבי פינוי/.test(q)){
   add('מתחילים בזיהוי המקרקעין, המצב הקיים ובעלי הזכויות. מצליבים תכנון בתוקף, היתר ותיק בניין. בוחנים תמורות, ייצוג, מימון, ערבויות, דיור חלופי ומסירה. סיווג בכרטיס אינו הכרזה על מתחם.');
   ref('מאגר מתחמים מוכרזים','https://www.gov.il/apps/moch/viewlist/renew/mithamey_maslul_misuy');
   ref('מדריך לבעלי הדירות','https://www.gov.il/he/pages/madrich_pinuy_binuy');
  }
 }
 const records=sources.flatMap(s=>(s.notes||[]).map(x=>({...x,s})));
 const cite=x=>ref(x.s.title+' · עמוד '+x.page,url(x.s.file_id)+'#page='+x.page);
 const topic=k=>{for(const x of records.filter(x=>x.topic===k)){add(x.body);cite(x)}};
 const matches=(re)=>re.test(q);
 const unitMatch=q.match(/(?:דיר[הת]|יחיד[הת]|פנטהאוז|דופלקס|יחד)\s*(?:מספר|מס|סידורי)?\s*(\d+)(?!\d)/);
 const floorMatch=q.match(/קומ[הת]\s*(?:(?:מספר|מס)\s*)?ה?(\d+|קרקע|ראשונה|שניי?ה|שלישית|רביעית|חמישית|שישית|שביעית|שמינית|תשיעית|עשירית)/);
 let floor=floorMatch?(/^\d+$/.test(floorMatch[1])?Number(floorMatch[1]):ord.indexOf(floorMatch[1].replace(/^שניה$/,'שנייה'))):null;
 let unit=unitMatch?Number(unitMatch[1]):null;
 const rooms=matches(/חדר|חד\b/), area=matches(/שטח|מטר|מ[״"]?ר(?: |$)|גודל|פלדלת|נטו|ברוטו|עיקרי|שירות/),outside=matches(/מרפס|חצר|גינה/),price=matches(/שווי|מחיר|עולה|תמחור|בכמה|ערך כספי/);
 const existing=matches(/קיימ|היום|מקוריות|עכשיו|נוכחי|לפני החיזוק/);
 const units=records.filter(x=>x.unit&&x.area);
 const relevant=rooms||area||outside||price||matches(/הורים|ממד|מוגן|כיוונ|כיוון|איזו קומה|איזה קומה|איזה צד|באיזו קומה|באיזה קומה|פרטים/);
 if(!unitMatch&&!floorMatch&&!existing&&!matches(/חלקה|מגרש|בניין|קומות|דירות|פרויקט|מרתף|חני|מעלית|מעליות|גוש|רחוב|ממד|מגרש/)){
   const follow=q.match(/^(?:ומה עם |ואילו |ו)?(\d+)$/);
   if(follow&&last.need==='unit')unit=+follow[1];
   else if(follow&&last.need==='floor')floor=+follow[1];
   else if(follow&&last.unit!=null)unit=+follow[1];
   else if(follow&&last.floor!=null)floor=+follow[1];
   else if(relevant&&!matches(/קומה|קומת/)){
     if(last.unit!=null)unit=last.unit;
     else if(last.floor!=null&&!matches(/דירה/))floor=last.floor;
   }
 }
 const askList=matches(/דירות|דירת גן|דירות גן|פנטהאוז/);
 const where=matches(/כתובת|מיקום|שכונ|באיזו עיר|רחוב|איזה עיר|ממוקם|איפה הנכס|איפה זה|היכן הנכס|איפה הבניין|איפה נמצא הנכס/);
 const land=matches(/מגרש|חלקה|גוש|קרקע רשו/);
 const park=matches(/חני[והי]|חניון|חניות|חנייה|חניה/);
 const lift=matches(/מעלית|מעליות/);
 const drawings=inventory.flatMap(file=>(file.observations||[]).map(o=>({...o,file})));
 const planRef=o=>ref('תוכנית לפרסום · גיליון '+o.sheet,url(o.file.id)+'#page='+o.sheet);
 const unitInfo=(x)=>{
   const f=x.floor===0?'קומת קרקע':'קומה '+x.floor;
   add('דירה '+x.unit+' בתכנון, '+f+' · '+x.rooms+' חדרים · '+n(x.area)+' מ״ר פלדלת. '+x.outdoor+' בשטח '+n(x.extra)+' מ״ר בנפרד. כיווני אוויר '+x.direction+'.');
   cite(x);
   const table=records.find(y=>y.unit===x.unit&&y.asking);
   if(table)cite(table);
   for(const o of drawings.filter(o=>o.unit===x.unit)){
     if(o.planArea&&o.numbered&&o.planArea!==x.area){
       add('פער לבדיקה בדירה '+x.unit+' · בשרטוט נקרא שטח של '+o.planArea+' מ״ר, לעומת '+x.area+' מ״ר פלדלת. בסיס המדידה בשרטוט לא אומת. יש לברר עם המתכנן לפני שימוש בשטח סופי.');
       planRef(o);
     }
     if(o.room&&((o.room==='ממ״ד'&&matches(/ממד|מוגן/))||(o.room==='חדר הורים'&&matches(/הורים/)))){
       add(o.room+' · מידות מסומנות בשרטוט '+o.dims+'. יש לאמת בתוכנית המקור.');
       planRef(o);
     }
   }
   if(price){
     if(x.price)add('דירה '+x.unit+' לפי השומה · '+n(x.price)+' ₪ כולל מע״מ.');
     for(const y of records.filter(y=>y.unit===x.unit&&y.asking)){
       add('לפי טבלת המכירות · '+n(y.asking)+' ₪ כולל מע״מ. מדובר במחירון. מחיר עסקה בפועל לא אומת.');
       cite(y);
     }
   }
 };
 const draw=(f)=>{
   for(const v of visuals.filter(v=>v.category==='floor'&&(f===0?/קומת הקרקע/.test(v.title):new RegExp('קומה '+f+'(?![0-9])').test(v.title))).slice(0,1))
    ref(v.title+' · '+v.sheet,v.url);
 };
 const evidence=(re)=>{
   for(const x of facts.filter(x=>x.payload?.value!==''&&x.payload?.value!=null&&x.payload.grade!=='missing'&&re.test(x.title+' '+x.payload.metric))){
    const t=x.payload;add(x.title+' · '+String(t.value)+(t.grade==='verified'?'':' (טעון אימות)'));ref(t.source||'ממצאים בכרטיס',t.url);
   }
 };
 if(matches(/נוף|הדמיה|הדמיות|סיור|תמונות|תמונה/)){
   const photos=inventory.filter(x=>x.section===4&&/\.(?:png|jpe?g|webp|avif)$/i.test(x.name));
   if(photos.length){add('תמונות והדמיות זמינות בתיק הנכס. אין להסיק מהדמיה מהו הנוף בפועל מהדירה.');for(const f of photos)ref(f.name,url(f.id))}
 }
 if(where&&!unitMatch){topic('location');if(!out.length&&p.city){add([p.street,p.house,p.city].filter(Boolean).join(' '));ref('כתובת בכרטיס הנכס')}}
 if(land&&!floorMatch){topic('parcel');evidence(/זיהוי וייעוד|siteArea/)}
 if(matches(/גישה|נכנסים|כניסה|מגיעים/)&&!park)topic('access');
 if(lift)topic('elevator');
 if(park){topic('parking');evidence(/parkingCount/)}
 if(matches(/מרתף/)&&!park)topic('basement');
 if(matches(/אדריכל|עורך הבקשה|תכנן/))topic('architect');
 if(matches(/מפרט|מטבח|חלונות|מיזוג/)&&!unitMatch)topic('spec');
 if(matches(/היתר|רישוי|רשוי|אישור|ועדה|החלטה|תיק בניין|מספר הבקשה/)){topic('permit');evidence(/היתר|ועדת|רישוי|ועדה/)}
 if(matches(/דלת כניסה|דלתות כניסה|דלת פלדלת/))topic('doors');
 if(matches(/תוספת לדיר|הרחב|ממד|מיגון|תמורה לדייר/)&&unit==null)topic('extension');
 if(unit!=null){
   const x=units.find(x=>x.unit===unit);
   ctx.unit=unit;
   if(x&&floor!=null&&x.floor!==floor){add('יש אי התאמה. דירה '+unit+' מופיעה ב'+(x.floor?'קומה '+x.floor:'קומת הקרקע')+'.');cite(x)}
   else if(x&&(relevant||/^(?:ומה עם |ו)?(?:דירה |דירת )?\d+$/.test(q))){
     if(matches(/נטו|ברוטו/))add('שטח הנטו או הברוטו המבוקש לא אומת בנפרד. הנתון הזמין הוא שטח פלדלת.');
     unitInfo(x);draw(x.floor);
   }else if(!x&&units.length)add('לא מצאתי נתונים נפרדים ומאומתים לדירה '+unit+'. לא ניתן להסיק את שטחה מחלוקת שטח הקומה.');
   if(x&&park)add('לא אומתה הצמדת חניה לדירה הזו.');
 }else if(floor!=null){
   ctx.floor=floor;
   const f=records.find(x=>x.floor===floor&&x.total);
   if(f&&(area||rooms||outside||askList||/^(?:ו?קומה )?\d+$/.test(q))){
     add((floor?'קומה '+floor:'קומת קרקע')+' בתכנון · '+n(f.total)+' מ״ר בסך הכול, מתוכם '+n(f.main)+' מ״ר עיקרי ו '+n(f.service)+' מ״ר שירות. '+(f.balcony?'מרפסות רשומות בנפרד בטבלת השטחים, '+n(f.balcony)+' מ״ר. ':'')+f.count+' דירות.');
     cite(f);draw(floor);
     if((rooms||askList||matches(/דירה/))&&units.some(x=>x.floor===floor))units.filter(x=>x.floor===floor).forEach(unitInfo);
     if(floor===7&&(rooms||outside||askList))add('שטחי מרפסות הגג בדירות ובטבלת הקומה אינם מסתכמים לאותו נתון. יש לבדוק את בסיס המדידה.');
     if(!units.some(x=>x.floor===floor)&&floor>0){topic('extension');if(rooms)topic('existing')}
   }
 }else if(!out.length){
   if(existing&&matches(/בניין|חדר|דירות|קומות|ברוטו/)&&!matches(/תוספ|מוצע|מתוכנ/))topic('existing');
   else if(matches(/כמה קומות|מספר קומות|גובה הבניין|קומות יש|קומות בבניין/)){topic('floors');evidence(/floors/)}
   else if(matches(/כמה דירות|כמה יחידות|מספר הדירות|מספר דירות|מספר היחידות|מספר יחידות|כמה יחד|דירות יש/)&&!rooms&&!matches(/דירות גן|פנטהאוז/)){topic('units');if(!out.length)evidence(/currentUnits|extraUnits|תמ״א/)}
   else if(matches(/שטח עיקרי|שטחי שירות|שטח שירות/)&&!matches(/קומה/))evidence(/currentMain|currentService|mainArea|serviceArea/);
   else if(units.length&&price&&matches(/כל הדירות|סך הכל|סהכ|פרויקט/)){
     const asking=records.filter(x=>x.asking);
     if(units.every(x=>x.price)){add('סכום שווי הדירות בשומה כולל מע״מ · '+n(units.reduce((s,x)=>s+x.price,0))+' ₪.');cite(units[0])}
     if(asking.length){add('סכום המחירון בטבלת המכירות כולל מע״מ · '+n(asking.reduce((s,x)=>s+x.asking,0))+' ₪. אלה אומדנים שונים. לא אומתו עסקאות מכירה.');cite(asking[0])}
   }
   else if(units.length&&matches(/קומה|קומת/)){ctx.need='floor';add('על איזו קומה מדובר? אפשר לציין מספר קומה או קומת קרקע.')}
   else if(units.length&&askList&&(rooms||matches(/דירות גן|דירת גן|פנטהאוז/))){
     const size=q.match(/(\d+)\s*חדר/);
     const list=units.filter(x=>(!size||+size[1]===x.rooms)&&(!matches(/פנטהאוז/)||x.outdoor==='מרפסת גג')&&(!matches(/דיר[ות]+ גן/)||x.floor===0));
     if(list.length){add('בטבלת הדירות המוצעות נמצאו '+list.length+' דירות מתאימות.');list.forEach(unitInfo)}
   }
   else if(units.length&&(rooms||outside||matches(/דירה|דירת|פלדלת/))){ctx.need='unit';add('לאיזו דירה הכוונה? ציינו מספר דירה. יש נתונים על דירות '+units.map(x=>x.unit).join(', ')+'.')}
   else if(units.length&&area&&matches(/^(מה |כמה |מהו )?(ה?שטח|מטרים|מטר|הגודל)( יש)?( של הנכס)?$/))add('איזה שטח לבדוק? ציינו מגרש, מספר קומה או מספר דירה.');
   else if(!units.length){
     if(rooms&&p.rooms){add('בכרטיס רשומים '+p.rooms+' חדרים.');ref('כרטיס הנכס')}
     if(area&&p.size&&!matches(/מרפס|מגרש|קומה|נטו|ברוטו|חצר/)){add('השטח הרשום בכרטיס הוא '+n(p.size)+' מ״ר. בסיס המדידה טעון אימות.');ref('כרטיס הנכס')}
     if(price&&p.price){add('המחיר הרשום בכרטיס הוא '+n(p.price)+' '+(p.currency||''));ref('כרטיס הנכס')}
   }
 }
 const tokens=words(q);
 if(!ctx.need){
   const found=[];
   for(const file of inventory){
     if(!file.searchable||file.state==='generated'||!file.facts?.length)continue;
     for(const x of file.facts||[]){
       const label=norm(x.name),line=norm(x.line);
       if(unit!=null&&!new RegExp('דיר[הת]\\s*(?:מספר|מס)?\\s*'+unit+'(?!\\d)').test(line))continue;
       if(floor!=null&&!new RegExp('קומ[הת]\\s*'+(floor||'קרקע')+'(?!\\d)').test(line))continue;
       if(!label||!(q.includes(label)||label.split(' ').every(t=>q.includes(t))||(lift&&label==='מעליות')||(park&&label==='חניות')||(rooms&&label==='חדרים')))continue;
       found.push({...x,file});
     }
   }
   if(found.some(x=>found.some(y=>y.name===x.name&&(x.value!==y.value||x.unit!==y.unit))))add('נמצאו ערכים שונים. יש לבדוק את ההקשר והגרסה בכל מסמך.');
   for(const x of found.slice(0,5)){
     add('חילוץ אוטומטי לבדיקה · '+x.name+' '+x.value+' '+(x.unit||'')+' · '+x.file.name);
     ref(x.file.name+' · מקטע '+x.page,url(x.file.id));
   }
 }
 if(!out.length&&unit==null&&floor==null){
   const ranked=facts.filter(x=>x.payload?.value!=null&&x.payload.value!==''&&x.payload.grade!=='missing').map(x=>({x,score:tokens.filter(w=>w.length>=3&&norm(x.title+' '+x.payload.value).includes(w)).length})).filter(r=>r.score).sort((a,b)=>b.score-a.score);
   for(const {x} of ranked.slice(0,3)){
    add('ממצא קשור בכרטיס · '+x.title+' · '+x.payload.value+(x.payload.grade==='verified'?'':' (טעון אימות)'));ref(x.payload.source||'ממצאים בכרטיס',x.payload.url);
   }
 }
 const excerpts=[],direct=out.length>0;
 for(const h of hits){
   if(excerpts.length>=3||!h.excerpt||h.score<1)continue;
   if(unit!=null&&!new RegExp('דיר[הת]\\s*(?:מספר|מס)?\\s*'+unit+'(?!\\d)').test(norm(h.excerpt)))continue;
   if(floor!=null&&!new RegExp('קומ[הת]\\s*'+(floor||'קרקע')+'(?!\\d)').test(norm(h.excerpt)))continue;
   if(!ctx.need&&(!direct||inventory.some(x=>x.id===h.file_id)||!refs.some(r=>r.link?.startsWith(url(h.file_id)))&&h.score>=2)){
     excerpts.push({text:h.excerpt,label:(p.type==='renewal'?'('+(scope.EstateFindings?.origin(inventory.find(f=>f.id===h.file_id)||{})||'מידע שהתקבל')+') ':'')+h.title+' · '+h.part,link:url(h.file_id)+(/^עמוד \d+$/.test(h.part)?'#page='+h.part.split(' ')[1]:'')});
   }
 }
 if(!out.length)add('לא מצאתי תשובה מבוססת במקורות שנבדקו.'+(excerpts.length?' מצורפים קטעים לעיון במקור.':' דרוש מסמך או פרט נוסף.'));
 return {out,refs,ctx,excerpts};
}

function bind({root,sb,asset,facts,edit,visuals}){
 const anchor=root.querySelector('.er-reports')||root.querySelector('#estateFiles');
 if(!anchor)return;
 const box=document.createElement('section');
 anchor.before(box);box.className='card eq';box.dir='rtl';box.lang='he';
 function el(node,tag,text,cls){
    const x=document.createElement(tag);if(text)x.textContent=text;
    if(cls)x.className=cls;if(tag==='button')x.type='button';node.append(x);return x;
 }
 function link(node,r){
   const ok=typeof r.link==='string'&&/^https:\/\//i.test(r.link);
   const x=el(node,ok?'a':'span',r.label+' '+window.MatrixProvenance.linkLabel(r.link,r.source||''));
   if(ok){x.href=r.link;x.rel='noopener noreferrer';x.target='_blank'}
 }
 const head=el(box,'div','','eq-row');
 el(head,'h2','שאלות על הנכס');
 const reset=el(head,'button','שאלה חדשה','btn');
 const note=el(box,'div','בודק מקורות…','eq-note');
 const info=el(box,'details'),infoTitle=el(info,'summary','מקורות לבדיקה'),infoList=el(info,'div','','eq-refs');
 info.hidden=true;
 const log=el(box,'div','','eq-log');log.setAttribute('aria-live','polite');
 const form=el(box,'form','','eq-form'),input=el(form,'textarea'),send=el(form,'button','שאל','btn');
 input.rows=2;input.maxLength=500;input.placeholder='אפשר לשאול כאן כל שאלה על הנכס';input.setAttribute('aria-label','שאלה על הנכס');send.type='submit';
 const chips=el(box,'div','','eq-chips');
 let last={},inflight=null;
 const file=()=>sb.from('estate_deal_files').select('asset_id,inventory,last_scan,issue').eq('asset_id',asset.id).maybeSingle();
 async function refresh(wait){
   if(!edit){note.textContent='לפי פרטי הכרטיס והממצאים הזמינים להרשאת הצפייה.';return {}}
   const [health,data]=await Promise.all([sb.from('estate_report_health').select('status,checked_at').maybeSingle(),file()]);
   const h=health?.data;
   let row=data?.data;
   const ok=h?.status==='DRIVE_CONNECTED'&&Date.now()-Date.parse(h.checked_at)<150000;
   const recent=()=>row?.last_scan&&Date.now()-Date.parse(row.last_scan)<30000&&!row.issue&&!row.inventory?.some(x=>x.state==='pending');
   if(ok&&row&&!recent()){
     await sb.rpc('rescan_estate',{deal:asset.id});
     if(wait){
       note.textContent='ממתין לסריקת תיק הנכס בדרייב…';
       for(let i=0;i<12&&box.isConnected;i++){
          await new Promise(resolve=>setTimeout(resolve,1500));
          row=(await file()).data;
          if(recent()||!row||row.issue&&i>9)break;
       }
     }
   }
   const inventory=row?.inventory||[];
   const manual=inventory.filter(x=>!['indexed','generated'].includes(x.state));
   const dataSources=await sb.from('estate_sources').select('file_id,title,notes').eq('asset_id',asset.id).eq('active',true).not('parent','is',null);
   const sources=dataSources?.data||[];
   const total=sources.length+inventory.filter(x=>x.searchable).length;
   const state=!ok?(h?.status==='DRIVE_AUTH_REQUIRED'?'נדרש חידוש הרשאת Google.':'אין אימות חי מול דרייב.'):!recent()?'סריקת התיק טרם אושרה.':'רשימת הקבצים עודכנה בדרייב.';
   note.textContent=state+' '+(ok&&recent()?'':'התשובות מסתמכות על מידע שנשמר בעבר. ')+(total?total+' מסמכים זמינים לחיפוש. ':'')+(manual.length?'יש חומרים שדורשים עיון נוסף.':'')+(dataSources?.error?' לא ניתן לקרוא את מאגר המקורות.':'');
   info.hidden=!(sources.length||inventory.length);
   infoTitle.textContent='מקורות ומצב הבדיקה';
   infoList.replaceChildren();
   for(const s of sources)link(infoList,{label:s.title+' · מקור מקושר',link:url(s.file_id)});
   for(const f of inventory)link(infoList,{label:f.name+' · '+(f.state==='generated'?'דוח שהופק':f.state==='indexed'?'טקסט לחיפוש':'דרוש עיון'),link:url(f.id)});
   return {sources,inventory};
 }
 function sync(wait){
   const load=()=>refresh(wait).catch(()=>{note.textContent='הסריקה אינה זמינה. מוצג מידע חלקי מהכרטיס.';return {}});
   if(!wait)return inflight=load();
   return (inflight||Promise.resolve()).then(load);
 }
 sync(false);
 function clear(){last={};log.replaceChildren();input.value='';input.focus()}
 reset.onclick=clear;
 form.onsubmit=async e=>{
   e.preventDefault();const q=input.value.trim();if(!q||send.disabled)return;
   reset.disabled=input.disabled=send.disabled=true;send.textContent='בודק…';
   try{
     const data=await sync(true);if(!box.isConnected)return;
     const terms=words(q);
     if(edit&&terms.length){
        const res=await Promise.resolve(sb.rpc('estate_search_pages',{deal:asset.id,words:terms})).catch(()=>null);
        data.hits=res?.data||[];
        if(!res||res.error)note.textContent+=' חיפוש בתוך מסמכים אינו זמין כרגע.';
     }
     const a=answer(q,{asset,facts,visuals,...data},last);
     if(!box.isConnected)return;
     const row=el(log,'article');el(row,'strong',q);
     for(const p of a.out)el(row,'p',p);
     const links=el(row,'div','','eq-refs');for(const src of a.refs)link(links,src);
     if(a.excerpts.length){
       const d=el(row,'details');d.open=!a.refs.length;
       el(d,'summary','קטעים רלוונטיים מהמסמכים לבדיקה');
       for(const x of a.excerpts){link(d,x);el(d,'p',x.text)}
     }
     last=a.ctx;input.value='';
     if(log.children.length>5)log.firstChild.remove();
     log.scrollTop=row.offsetTop-log.offsetTop;
   }catch{el(log,'p','לא ניתן להשלים את בדיקת המקורות. נסו שוב.')}
   finally{reset.disabled=input.disabled=send.disabled=false;send.textContent='שאל'}
 };
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}};
 for(const q of ['מה זכויות הבנייה?','כמה חדרים יש?','מה שטח הקומה?','כמה מעליות יש?','איפה הנכס?']){
    el(chips,'button',q,'btn').onclick=()=>{if(!send.disabled){input.value=q;form.requestSubmit()}};
 }
}
const api={bind,answer,words};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else scope.EstateQA=api;
})(globalThis);
