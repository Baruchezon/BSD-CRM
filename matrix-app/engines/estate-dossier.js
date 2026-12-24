'use strict';
const renewal = require('./estate-renewal');
const catalog = require('./estate-catalog');
const core = require('./estate-core');
const titles = {
  summary:'תקציר מנהלים', rights:'זכויות ותכנון', plans:'שרטוטים ושטחים',
  market:'חקר שוק ועסקאות השוואה', valuation:'הערכת שווי', finance:'ניתוח כלכלי ומימון',
  risk:'כדאיות וסיכונים', gaps:'סתירות ומסמכים חסרים', investors:'משקיעים מתאימים', decision:'המלצה להמשך טיפול',
};
const esc = v => String(v ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const label = v => catalog.dictionary[v]?.[0] || ({homeType:'מגורים',industrial:'תעשייה',retail:'מסחר',land:'קרקע',office:'משרד'})[v] || v;
const num = v => Number.isFinite(v) ? v.toLocaleString('he-IL',{maximumFractionDigits:2}) : 'חסר';
const grades = {pending:'ממתין לאימות',missing:'חסר',estimate:'הערכה',verified:'מאומת בכרטיס'};
const link = (url,title) => /^https:\/\/[^\s]+$/i.test(url) ? '<a href="'+esc(url)+'">'+esc(title)+'</a>' : esc(title);
const source = p => link(p.url,p.source || 'מקור חסר')+' · '+esc(p.asof||'ללא תאריך');
const heading = text => '<h2>'+esc(text)+'</h2>';
const para = text => '<p>'+esc(text)+'</p>';
const list = values => '<ul>'+values.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
const field = (k,v) => '<div class="field"><small>'+esc(k)+'</small><b>'+esc(v || 'חסר')+'</b></div>';
const grid = items => '<section>'+items.map(x=>field(...x)).join('')+'</section>';
const table = (cols,rows) => rows.length ? '<table><thead><tr>'+cols.map(k=>'<th>'+esc(k)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(s=>'<td>'+s+'</td>').join('')+'</tr>').join('')+'</tbody></table>' : '';
const evidence = arr => table(['נתון','ממצא','מצב ומקור'],arr.map(({title,payload:p})=>[esc(title),esc(p.value||'חסר')+'<small>'+esc(p.scope)+'</small>',esc(grades[core.grade(p)])+'<small>'+source(p)+'</small>']));
function evaluate(m){
 const money=v=>v!==null && v!==undefined && String(v).trim()!=='' && Number.isFinite(+v) && +v>=0 && +v<1e12;
 if(!m || !Array.isArray(m.units)||!m.units.length || !Array.isArray(m.costs)||!m.costs.length || !money(m.vat)||+m.vat>100 || !String(m.source||'').trim())return;
 const ids=new Set();
 let gross=0,base=0,area=0;
 for(const r of m.units){
  if(!Array.isArray(r)||!String(r[0]??'').trim()||ids.has(String(r[0]).trim())||!money(r[3])||+r[3]<=0||!money(r[5])||+r[5]<=0)return;
  ids.add(String(r[0]).trim());gross+=+r[5];area+=+r[3];
 }
 for(const row of m.costs){
  if(!Array.isArray(row)||!String(row[0]||'').trim()||!money(row[1]))return;
  base+=+row[1];
 }
 if(!(base>0))return;
 let finance=+m.finance;
 if(m.mode==='rate'){
  if(![m.rate,m.months,m.fees,m.loan].every(money)||+m.rate>100||!(+m.months>0)||+m.months>600)return;
  finance=m.loan*m.rate/100*m.months/12+(+m.fees);
 }else if(!money(m.finance))return;
 const net=gross/(1+m.vat/100),cost=base+finance,profit=net-cost;
 const sensitivity=[[1,1],[1,1.1],[.9,1],[.9,1.1]].map(([a,b])=>[net*a,cost*b,net*a-cost*b,100*(net*a-cost*b)/(cost*b)]);
 return {gross,net,base,finance,profit,cost,area,onCost:100*profit/cost,margin:100*profit/net,breakEven:cost*(1+m.vat/100)/area,sensitivity};
}
function projectData(ctx){
 const a=ctx.authority?.summary||{},p=ctx.asset.payload;
 const m=renewal.active(p)?null:p.feasibility||(!a.study&&!a.financeNotice?a.baseline:null),x=evaluate(m);
 const z=v=>Math.round(v).toLocaleString('he-IL'),pc=v=>v.toFixed(2)+'%';
 const samples=a.samples||a.marketSamples||[];
 const sales=ctx.collection?.sales||[];
 const marketLeads=sales.length?heading('גובמאפ · עסקאות לבדיקת התאמה בלבד')+para('העסקאות טרם אומתו ברשות המסים ואינן משמשות לחישוב שווי.')+
    table(['כתובת','מועד','שטח מדווח','מחיר בש״ח','מזהה'],sales.map(v=>[esc(v.address),esc(v.date),esc(v.area),z(v.amount),esc(v.id)])):'';
 const t=ctx.collection?.registers;
 const group=(title,rows)=>rows?.length?heading(title)+table(['גוש / חלקה / תת חלקה','כתובת מוצלבת','מועד','סוג','שטח מדווח','חלק נמכר','מחיר בש״ח'],
   rows.map(v=>[esc(v.id),esc(v.address),esc(v.date),esc(v.nature),esc(v.area||'חסר'),v.share?num(v.share*100)+'%':'חסר',z(v.amount)])):'';
 const tax=(t?.history?.length||t?.nearby?.length)?heading('עסקאות רשות המסים דרך גרסאות לעם')+
  para('מועד העותק '+(t.snapshot||'חסר')+' · הנתונים אינם מאומתים בזמן אמת. מחיר של חלק מהזכויות אינו מחיר של הנכס כולו. הרשומות אינן משמשות להערכת השווי.')+
  link(require('./estate-registers').source,'מקור העסקאות ומועדי העדכון')+group('היסטוריית החלקה',t.history)+group('סביבת הנכס · מדגם לבדיקה',t.nearby):'';
 const comparison=tax+marketLeads+(samples.length?heading('עסקאות בסביבה לעיון')+
   para(a.samples?'לפי עמודי קובץ 38 עד 41 בדוח השמאי. המחיר למ״ר משוקלל לפי הדוח.':'מחירים מעוגלים מהפרסום במרקט 2. החישוב לפי שטח מדווח.')+
   para('נדרשת בדיקה עצמאית ברשות המסים. אין להסיק שווי ממוצע ללא התאמה למועד, לטיפוס, למיקום ולמצב הפיזי.')+
   table(['כתובת','מועד','מ״ר',a.samples?'חוץ':'חדרים','מחיר ₪','₪ למ״ר',a.samples?'עמוד':'זיהוי'],samples.map(row=>row.map((v,i)=>i===4||i===5?z(v):esc(v))))+
   (a.marketUrl?link(a.marketUrl,'מקור נתוני הרחוב'):''):'');
 const info=[a.building,a.planning,a.history,a.registry].filter(Boolean).map(para).join('')+
  (a.appraisal?link('https://drive.google.com/file/d/'+encodeURIComponent(a.appraisal)+'/view','דוח השמאי בתיק הנכס'):'');
 const figures=(ctx.illustrations||[]).filter(v=>/^data:image\/(?:jpeg|webp|png);base64,[a-zA-Z0-9+/=]+$/.test(v.image)).map(v=>
    '<article style="break-inside:avoid">'+heading(v.title)+'<img style="display:block;max-width:100%;max-height:690px;margin:auto" src="'+v.image+'">'+para(v.source||'שרטוט מכרטיס הנכס')+'</article>').join('');
 if(!x)return {comparison,info,figures};
 const flow=a.monthly;
 const monthly=flow&&!p.feasibility&&flow.sales?.length===30?
 '<div class="monthly">'+heading('תזרים דוח המקור · אלפי ₪')+
 para('לפי עמודי קובץ 47 ו 48. לפני קבלת ההיתר הונחו 7,328 הון עצמי ו 2,687 הוצאות. תקבולים ועלויות מעוגלים. חשיפה חיובית מייצגת צורך באשראי ויתרה שלילית מייצגת עודף מקורות.')+
 table(['חודש','תקבולי מכירה','עלויות כולל מימון','חשיפה בסוף החודש'],flow.sales.map((v,i)=>[String(i+1),z(v),z(flow.out[i]),z(flow.exposure[i])]))+'</div>':'';
 const project=heading('דוח אפס ראשוני · תחזית הכנסות ועלויות')+para(m.source)+
  para('תחשיב עבודה בשקלים לפני מס על הרווח. אינו שומה חתומה או אישור למימון. המחירים וההוצאות הם הנחות לבחינה.')+
  grid([['דירות יזם',m.units.length],['שטח פנימי למכירה במ״ר',num(x.area)],['מכירות כולל מע״מ',z(x.gross)],['הכנסות ללא מע״מ',z(x.net)],['סך עלויות',z(x.cost)],['רווח לפני מס',z(x.profit)],['רווח ביחס לעלות',pc(x.onCost)],['רווח ביחס להכנסה',pc(x.margin)]])+
  heading('דירות למכירה · מע״מ לפי הנחת '+m.vat+'%')+
  table(['דירה','קומה','חדרים','שטח','חוץ','₪ למ״ר פנימי','כולל מע״מ','לפני מע״מ'],m.units.map(r=>[...r.slice(0,5).map(esc),z(r[5]/r[3]),z(r[5]),z(r[5]/(1+m.vat/100))]))+
  para('מחיר למ״ר פנימי מחושב ממחיר הדירה המלא חלקי שטח הדירה, ללא מקדמי חוץ. הוא שונה מהמחיר המשוקלל בטבלת ההשוואה.')+
  heading('תקציב הפרויקט ללא מע״מ')+table(['סעיף','סך בש״ח'],[...m.costs.map(r=>[esc(r[0]),z(r[1])]),['מימון וערבויות',z(x.finance)],['סך הכול',z(x.cost)]])+
  heading('הון ומימון')+grid([['הון עצמי בש״ח',m.equity!==''&&m.equity!=null?z(m.equity):'נדרש בירור'],['משך בחודשים',m.months]])+
  para(m.mode==='rate'?'אשראי ממוצע '+z(m.loan)+' ₪ בריבית שנתית פשוטה של '+m.rate+'% לאורך התקופה, בתוספת '+z(m.fees)+' ₪ עמלות וערבויות.':'תקציב מימון כולל לפי המקור. לא הונחה ריבית בנק שלא תועדה.')+
  heading('רגישות הרווח ושיעורו ביחס לעלות')+table(['תרחיש','הכנסה','עלות','רווח','שיעור'],x.sensitivity.map(([n,c,r,p],i)=>[['בסיס','תוספת עלויות 10%','ירידת הכנסות 10%','שני השינויים יחד'][i],z(n),z(c),z(r),pc(p)]))+
  para('מחיר מכירה ממוצע לאיזון כולל מע״מ בשקלים למ״ר פנימי · '+z(x.breakEven))+(a.audit?para('לפי דוח המקור בלבד. '+a.audit):'');
 return {project,comparison,info,figures,monthly};
}
function municipal(ctx){
  const s=ctx.authority?.summary;
  const files=ctx.files?.filter(f=>Number(f.section)===2 && /^[\w-]{10,150}$/.test(f.id))||[];
  const index=files.length?heading('מסמכים בתיק התכנון בדרייב')+
    table(['פתיחת מסמך'],files.map(f=>[link('https://drive.google.com/file/d/'+f.id+'/view',f.name)])):'';
  if(!s)return index;
  const date=new Date(ctx.authority.checked_at).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'});
  return heading('מידע מהוועדה המקומית · '+date)+
    grid([['תיק בניין',s.buildingFile],['כתובת נוספת',s.alias],['שטח חלקה במ״ר',s.area],['מגרש',s.lot]])+
    [s.rights,s.conditions,s.footprint,s.verification,s.metro,s.permits].filter(Boolean).map(para).join('')+
    [[s.cityInfo,'דף מידע עירוני'],[s.zoningRules,'הוראות התוכנית'],[s.planningMap,'תשריט']].filter(([url])=>/^https:\/\/(?:handasi\.complot|archive\.gis-net)\.co\.il\//.test(url)).map(([url,label])=>link(url,label)).join(' · ')+para('יתרת זכויות הבנייה טרם נקבעה. נדרשת השוואה בין התוכניות התקפות, ההיתרים והבנייה בפועל.')+
    list((s.plans||[]).map(v=>v[1]))+list((s.requests||[]).map(v=>v[1]))+index;
}
function diff(files) {
  const groups = new Map();
  for (const f of files) for(const x of f.facts||[]){
    const key=x.name+' '+(x.unit||'');
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push({...x,file:f.name,id:f.id});
  }
  return [...groups].filter(([,a])=>new Set(a.map(x=>x.id)).size>1 && new Set(a.map(x=>String(x.value))).size>1);
}
  const dist = ([x, y], [u, v]) => Math.hypot(x - u, y - v);
  const cross = ([x, y], [a, b], [u, v]) =>
    (a - x) * (v - y) - (b - y) * (u - x);
  function intersect(a, b, c, d) {
    const overlaps = (k) =>
      Math.min(a[k], b[k]) <= Math.max(c[k], d[k]) &&
      Math.min(c[k], d[k]) <= Math.max(a[k], b[k]);
    return (
      overlaps(0) &&
      overlaps(1) &&
      cross(a, b, c) * cross(a, b, d) <= 0 &&
      cross(c, d, a) * cross(c, d, b) <= 0
    );
  }
  function geometry(points, mode, cal, metres) {
    const len = points.length,
      area = mode === "area";
    if (
      ![...points, ...cal].every(
        (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite),
      )
    )
      return null;
    if (
      !["area", "length"].includes(mode) ||
      !Number.isFinite(metres) ||
      metres < 0.0001 ||
      metres > 1e6 ||
      cal.length !== 2 ||
      dist(...cal) < 5 ||
      (area ? len < 3 || len > 256 : len !== 2)
    )
      return null;
    const scale = metres / dist(...cal),
      sides = [];
    let twice = 0;
    for (let i = 0; i < (area ? len : 1); i++) {
      const a = points[i],
        b = points[(i + 1) % len];
      if (!dist(a, b)) return null;
      sides.push(dist(a, b) * scale);
      if (!area) break;
      const prev = points[(i + len - 1) % len];
      if (
        cross(prev, a, b) === 0 &&
        (prev[0] - a[0]) * (b[0] - a[0]) + (prev[1] - a[1]) * (b[1] - a[1]) > 0
      )
        return null;
      twice += cross(points[0], a, b);
      for (let j = i + 2; j < len; j++) {
        if (!i && j === len - 1) continue;
        if (intersect(a, b, points[j], points[(j + 1) % len])) return null;
      }
    }
    if (area && !twice) return null;
    const length = sides.reduce((s, x) => s + x, 0),
      value = area ? (Math.abs(twice) * scale * scale) / 2 : length;
    return Number.isFinite(value) && value > 0
      ? { length, sides, value }
      : null;
  }

function make(kind,ctx,font=''){
  const {asset:a,records,visuals=[],files=[],investors=[],measurements=[],scan}=ctx;
  const p=a.payload, type=k=>records.filter(r=>r.kind===k), ev=type('evidence');
  const verified=ev.filter(r=>core.grade(r.payload)==='verified');
  const needs=ev.filter(r=>core.grade(r.payload)!=='verified');
  const gaps=diff(files), unread=files.filter(f=>!['indexed','generated'].includes(f.state));
  const scenarios=type('scenario').map(r=>({name:r.title,i:r.payload.inputs,x:core.finance(r.payload.inputs||{})})).filter(r=>r.x && r.i.currency===p.currency);
  const open=type('task').filter(r=>!r.payload.done);
  const research=type('research').find(r=>r.payload.state!=='queued'&&(!a.rev||+r.payload.revision===+a.rev))?.payload;
  const money=n=>num(n)+' '+(p.currency||'');
  const comps=[],seen=new Set();
  for(const r of verified){
    const x=r.payload, id=x.saleId?.trim();
    if(x.metric!=='comparable' || !id || seen.has(id) || x.saleCurrency!==p.currency ||
       !(+x.salePrice>0 && +x.saleArea>0 && Number.isFinite(+x.salePrice/+x.saleArea)) ||
       !x.saleDate || x.saleDate>core.today() || !x.comparableConfirmed)continue;
    seen.add(id); comps.push(r);
  }
  const rates=comps.map(r=>r.payload.salePrice/r.payload.saleArea).sort((a,b)=>a-b);
  const lack=[];
  if(!p.block||!p.parcel)lack.push('להשלים זיהוי גוש וחלקה או מזהה רישום מקביל');
  if(!p.capacity)lack.push('להשלים אסמכתה לזכויות ולמגבלות הבנייה');
  if(!p.permitStage || !['issued','na'].includes(p.permitStage))lack.push('לבדוק את שלב הרישוי מול רשות התכנון ולצרף אסמכתה');
  if(!verified.length)lack.push('לאמת את ממצאי הכרטיס מול מסמכי המקור');
  if(needs.length)lack.push('להשלים בדיקה של '+needs.length+' ממצאים');
  if(!scan || unread.length)lack.push('להשלים בדיקה ידנית של המסמכים שטרם נסרקו במלואם');
  if(gaps.length)lack.push('ליישב '+gaps.length+' פערים אפשריים בין מסמכים');
  if(!scenarios.length)lack.push('לשמור תרחיש מימון מלא במטבע הנכס');
  if(comps.length<3)lack.push('להשלים לפחות שלוש עסקאות סגורות בנות השוואה עם מקור ותאריך');
  const ident=[['סוג הנכס',label(p.subtype||p.type)],['סוג העסקה',label(p.deal)],['זיהוי מקרקעין',[p.block&&'גוש '+p.block,p.parcel&&'חלקה '+p.parcel].filter(Boolean).join(' · ')],['ייעוד',p.usage]];
  let html='', draft=!!lack.length;
  const missing=reason=>({state:'missing',reason});
  const plans=ev.filter(r=>!['general','comparable'].includes(r.payload.metric)||/שטח|מ״ר|קומה|חניה/.test(r.title));
  const sections=['rights','market','valuation','finance'].includes(kind)?projectData(ctx):{};
  switch(kind){
  case 'summary':
    html=grid(ident)+heading('תמונת מצב')+para([p.terms,p.notes].filter(Boolean).join(' · ')||'תנאי העסקה טרם תועדו')+
      grid([['ממצאים מאומתים',verified.length+' מתוך '+ev.length],['מחיר בכרטיס',+p.price>0?money(+p.price):'טרם הוזן']])+
      heading('עיקרי הממצאים')+(evidence(verified.slice(0,6))||para('אין עדיין ממצאים מאומתים'))+heading('להשלמה')+list(lack);
    break;
  case 'rights':
    html=grid(ident.concat([['תוכנית',p.planRef],['שלב התוכנית',label(p.planStage)],['מספר בקשה או היתר',p.permitRef],['מצב רישוי',label(p.permitStage)]]))+
      heading('זכויות ומגבלות')+para(p.capacity||'היקף הזכויות טרם אומת')+sections.info+municipal(ctx)+
      evidence(ev.filter(r=>/זכוי|היתר|רישוי|תכנון|ועדה|בנייה|מגרש|תמ״א|בעלות|ייעוד/.test(r.title)))+
      heading('תוכניות שאותרו לבדיקה')+
      (table(['מספר','שם התוכנית','מצב במקור'],(research?.entries||[]).map(x=>[link(x.url,x.number),esc(x.name),esc(x.status)]))||para('אין תוצאות מקושרות'))+para('הצלבת מפות היא בדיקה ראשונית. יש לעיין בהיתר ובמסמכי הזכויות החתומים.');
    draft=true;break;
  case 'plans':
    const originals=files.filter(f=>[0,2].includes(+f.section)&&/גרמושק|תכנית הגשה|תוכנית הגשה|תשריט|שרטוט|\.dw[gf]$/i.test(f.name)&&/^[\w-]{10,150}$/.test(f.id));
    if(!plans.length&&!visuals.length&&!originals.length)return missing('נדרשים שרטוטים או ממצאי שטחים בכרטיס');
    html=heading('שטחים ומידות לפי מקור')+evidence(plans)+heading('גיליונות ושרטוטים')+table(['מסמכי מקור בדרייב'],originals.map(x=>[link('https://drive.google.com/file/d/'+x.id+'/view',x.name)]))+
      table(['תוכנית','גיליון','מקור'],visuals.map(v=>[esc(v.title),esc(v.sheet),link(v.url,v.source)]))+
      heading('מדידות שנשמרו בכרטיס')+(table(['תוכנית','סימון','מידה'],measurements.map(m=>[esc(visuals.find(v=>v.id===m.visual_id)?.title),esc(m.label),num(geometry(m.points,m.mode,m.calibration,+m.metres)?.value)+(m.mode==='area'?' מ״ר':' מ׳')]))||para('טרם נשמרו מדידות ידניות'))+
      para('אין לחבר שטחים מבוקשים וקיימים ללא אימות בסיס המדידה והגרסה.');
    break;
  case 'market':case 'valuation':{
    if(kind==='market'&&sections.comparison&&!comps.length){html=grid(ident)+sections.comparison+sections.info;draft=true;break}
    if(!comps.length)return missing('יש להוסיף ממצא מסוג עסקת השוואה סגורה ולאמת את המקור');
    if(kind==='valuation' && (rates.length<3||!(+p.size>0)))return missing('נדרשים שטח נכס ושלוש עסקאות השוואה מאומתות לפחות');
    html=grid(ident)+sections.info+municipal(ctx)+sections.comparison;
    const mid=(rates[Math.floor((rates.length-1)/2)]+rates[Math.floor(rates.length/2)])/2;
    html+=grid([['עסקאות להשוואה',String(rates.length)],['חציון למ״ר',money(mid)]]);
    if(kind==='valuation')html+=heading('אומדן השוואתי ראשוני')+para('חציון למ״ר כפול שטח של '+num(+p.size)+' מ״ר נותן '+money(mid*p.size)+'. טווח לפי מחירי הקצה במדגם הוא '+money(rates[0]*p.size)+' עד '+money(rates.at(-1)*p.size)+'.');
    html+=heading('עסקאות סגורות שאושרו להשוואה')+table(['מזהה ותאריך','שטח במ״ר','מחיר','למ״ר','מקור'],comps.map(({payload:x})=>[esc(x.saleId)+'<small>'+esc(x.saleDate)+'</small>',num(+x.saleArea),esc(money(+x.salePrice)),esc(money(x.salePrice/x.saleArea)),source(x)]))+
      para('המדגם כולל עסקאות שתועדו בכרטיס בלבד. לא בוצעו התאמות לזמן, לקומה או למצב הנכס. יש לבדוק התאמה מקצועית לפני הסתמכות.');
    draft=true;break;
  }
  case 'finance':
    if(renewal.active(p)){
      const model=renewal.calculate(p);
      if(!model.ready)return missing('התחדשות עירונית · חסרים נתונים או אימות בכרטיס · '+[...model.sources,...model.errors].slice(0,4).join(' · '));
      const {d,lines,mix}=model,r=p.renewal;
      html=grid(ident)+heading('התחדשות עירונית · תחשיב לפי נתוני הכרטיס')+
        para('בדיקת עבודה לפי מסמכים שסומנו בכרטיס. אין בכך אישור זכויות או היתר בנייה.')+
        grid([['דירות קיימות',num(d.old)],['דירות בסיום',num(d.total)],['תמורה או שימור',num(d.returns)],['דירות יזם',num(d.developer)],['מ״ר עיקרי מתוכנן',num(d.mainUsed)],['מ״ר שירות מתוכנן',num(d.serviceUsed)],['מכר כולל מע״מ',money(d.gross)],['מכר ללא מע״מ',money(d.net)],['בנייה ישירה',money(d.direct)],['עלויות עקיפות כולל מימון',money(d.indirect)],['סך הוצאות',money(d.cost)],['רווח לפני מס',money(d.profit)],['רווח על העלות',num(d.margin)+'%'],['רווח שנתי ממוצע',money(d.annual)]])+
        heading('תמהיל ותמורות · מחירי מכר כולל מע״מ')+
        table(['קבוצה','כמות','מ״ר פנימי ליחידה','מתוכם הרחבה','חוץ ליחידה','מחיר למ״ר פנימי','מחיר למ״ר חוץ','מכר כולל'],mix.map(v=>[esc(v.type+' · '+v.label),...[v.n,v.inside,v.extra,v.bal+v.roof+v.garden,v.rate,v.outside,v.gross].map(num)]))+
        para('חניות נפרדות '+money(d.parkSell*d.parkPrice)+' · תוספות '+money(d.extras)+' · מסחר '+money(d.shopSales))+
        heading('עלויות ללא מע״מ בשקלים')+
        para('בסיס הליווי כולל בנייה ישירה והוצאות מהריסה עד שיווק, ללא רכישה, החתמה, ערבויות ומימון. שיעור המימון הוא לכל התקופה.')+
        table(['סעיף','בסיס','כמות או סכום','מחיר או אחוז','עלות'],lines.filter(v=>v.qty>0).map(v=>[esc(v.name),esc(v.unit),num(v.qty),num(v.rate)+(v.percent?'%':''),num(v.amount)]))+
        heading('רגישות לשינוי במחיר מ״ר פנימי ליזם בשקלים')+
        table(['שינוי','מכר נטו','הוצאות','רווח','רווח על העלות'],renewal.sensitivity(p).filter(v=>v.valid).map(v=>[num(v.delta),num(v.net),num(v.cost),num(v.profit),num(v.margin)+'%']))+
        renewal.fields.map(([title,group])=>heading(title)+table(['נתון','ערך'],Object.entries(group).map(([k,label])=>[esc(label),esc(r[k])]))).join('')+
        sections.info+municipal(ctx)+sections.comparison;
      draft=true;break;
    }
    if(sections.project){
      html=grid(ident)+sections.project+heading('הנכס והמסגרת התכנונית')+sections.info+municipal(ctx)+sections.comparison;
      draft=true;break;
    }
    if(p.market==='IL'&&(ctx.authority?.summary?.financeNotice||comps.length<3||p.feasibility))return missing('חסר בסיס מתועד לדוח אפס. דרושים תמהיל, מחירי מכירה, עלויות רכישה ובנייה ותנאי מימון.');
    if(!scenarios.length)return missing('יש לשמור תרחיש במחשבון הכדאיות במטבע הנכס');
    for(const {name,i,x} of scenarios)html+=heading(name)+grid([['מחיר רכישה',money(+i.price)],['הון עצמי',money(x.equity)],['תשואה ברוטו',num(x.gross)+'%'],['תשואה תפעולית',num(x.net)+'%'],['החזר חודשי',money(x.payment)],['תזרים חודשי',money(x.cashflow)],['ריבית מצטברת',money(x.interest)],['הכנסה תפעולית שנתית',money(x.annual)]])+
      table(['הנחת חישוב','ערך','מקור ותאריך'],Object.entries({rent:'שכירות חודשית',expenses:'הוצאות לחודש',costs:'עלויות רכישה נוספות',loan:'הלוואה',rate:'ריבית באחוזים',years:'שנים',empty:'חודשי ריקנות'}).map(([k,l])=>[l,esc(i[k]),esc([i['ref_'+k],i['asof_'+k]].filter(Boolean).join(' · ')||'הנחת תרחיש')]));
    html+=para('סימולציה לפי נתוני המחשבון בכרטיס. התזרים משקלל חודשי ריקנות, הוצאות והחזר הלוואה בתשלומים שווים.');draft=true;break;
  case 'risk':case 'decision':
    html=heading(lack.length?'נדרשת השלמת בדיקות לפני קבלת החלטה':'התיק מוכן לבחינה מקצועית')+
      para(p.offered?'הנכס מסומן כזמין להצעה בכרטיס.':'הנכס אינו מסומן כזמין להצעה.')+
      list(lack.concat(scenarios.filter(s=>s.x.cashflow<0).map(s=>'תזרים חודשי שלילי בתרחיש '+s.name+' בסך '+money(s.x.cashflow))))+
      (kind==='risk'?heading('נקודות שדורשות אימות')+evidence(needs):
        heading('משימות פתוחות לפי מועד')+(table(['משימה','יעד'],open.sort((a,b)=>String(a.payload.date).localeCompare(String(b.payload.date))).map(x=>[esc(x.title),esc(x.payload.date)]))||para('אין משימות פתוחות'))+
        heading('הצעד הבא')+para(lack[0]||'להעביר את הממצאים לבחינת הגורם המקצועי לפני קבלת החלטה'));
    draft=true;break;
  case 'gaps':
    html=heading('פערים אפשריים בין מסמכים')+para('מועד סריקה אחרונה בדרייב • '+(scan?new Date(scan).toLocaleString('he-IL',{timeZone:'Asia/Jerusalem'}):'לא הושלמה סריקה'))+
      (gaps.map(([k,rows])=>heading(k)+table(['קובץ','מקטע','ערך','הקשר'],rows.map(x=>[esc(x.file),esc(x.page),esc(x.value),esc(x.line)]))).join('')||para('לא זוהו ערכים שונים בטקסט שחולץ. אין בכך אישור להתאמה.'))+
      heading('ממצאים להשלמה')+evidence(needs)+heading('בדיקות נדרשות')+list(lack)+list(unread.map(x=>x.name));
    break;
  case 'investors':{
    if(!p.offered || p.deal==='study')return missing('הנכס אינו זמין להצעה ולהתאמות');
    const matches=investors.filter(b=>catalog.match(p,b.payload));
    html=heading('התאמות מתוך מאגר הנדל״ן')+para('נבחנו '+investors.length+' כרטיסים פעילים. נמצאו '+matches.length+' התאמות. הרשימה פנימית בלבד. לא נשלחה פנייה.')+
      table(['רוכש','תקציב מרבי','אזורי חיפוש'],matches.map(b=>[esc(b.title),esc(money(+b.payload.budget)),esc(b.payload.areas||b.payload.city||'ללא הגבלה')]));
    draft=false;break;
  }
  default:throw Error('unknown report');
  }
  if(kind==='plans' && ctx.reviewed?.length){
    const units=ctx.reviewed.filter(n=>n.unit && n.area);
    if(units.length)html+=heading('דירות לפי מסמכי התכנון והשומה')+table(['דירה','קומה','חדרים','פלדלת במ״ר','שטח נלווה במ״ר','מקור'],units.map(u=>[u.unit,u.floor||'קרקע',u.rooms,u.area,u.outdoor+' '+u.extra,u.source+' עמ׳ '+u.page].map(esc)))+para('נתוני תכנון בלבד. יש לאמת מול היתר ותוכניות מכר.');
  }
  const differences=files.flatMap(f=>(f.observations||[]).flatMap(o=>
    (ctx.reviewed||[]).filter(u=>o.numbered && o.planArea && u.area && u.unit===o.unit && o.planArea!==u.area)
      .map(u=>[o.unit,o.planArea,u.area,f.name+' · גיליון '+o.sheet,u.source+' · עמוד '+u.page])));
  if(differences.length && !['investors'].includes(kind)){
    html+=heading('שטחי דירות המחייבים בירור')+table(['דירה','כיתוב בשרטוט במ״ר','פלדלת במ״ר','שרטוט','מקור לשטח פלדלת'],differences.map(row=>row.map(esc)))+
      para('בסיס המדידה בשרטוט טעון אימות. אין להציג שטח סופי לפני בירור עם המתכנן.');
    draft=true;
  }
  if(unread.length || ctx.outdated){
    html+=heading('מגבלות בדיקת המקורות')+para('קבצים המחייבים עיון נוסף או בדיקה חזותית • '+unread.length+' | מקורות שהשתנו או אינם זמינים • '+(ctx.outdated||0));
    draft=true;
  }
  if(ctx.clauses?.length){
    html+=heading('סעיפי תכנון לבדיקה מול המקור')+para('קטעי איתור או הערות קריאה. תחולת התוכנית אינה מוכחת מהופעת מונח. יש לבדוק את מלוא הסעיף, הטבלה והחריגים.')+
      table(['מסמך ומיקום','קטע לבדיקה'],ctx.clauses.map(([f,part,body])=>[link('https://drive.google.com/file/d/'+f.id+'/view',f.name)+'<br>'+esc(part),esc(body)]));
    draft=true;
  }
  if(ctx.collection?.notes?.length){
    html+=heading('תוצאות איסוף המסמכים')+list(ctx.collection.notes);
    draft=true;
  }
  if(kind==='finance'&&sections.monthly)html+=sections.monthly;
  if(sections.figures)html+=sections.figures;
  const state=draft?'draft':'done';
  return {state,html:'<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><style>'+font+
    'body{font:15px/1.55 Heebo,Arial,sans-serif;color:#14352f;margin:0}header{border-top:6px solid #085743;padding:14px 0;border-bottom:2px solid #c39b51;margin-bottom:18px}strong{color:#08604a}aside{float:left;color:#814d10}h1{font-size:27px;margin:8px 0}h2{font-size:18px;color:#075b49;break-after:avoid;margin:19px 0 7px}p,ul{margin:6px 0}li{padding:3px}section{break-inside:avoid;display:grid;grid-template-columns:1fr 1fr;gap:6px}.field{background:#f0f6f4;padding:8px 12px;break-inside:avoid}small{display:block;color:#49655e}a{color:#00665b}td{unicode-bidi:plaintext}.monthly{break-before:page}.monthly td{padding:2px 6px;direction:ltr;text-align:right}.monthly th{padding:4px}.monthly tr:nth-child(even){background:#f2f7f6}article{break-before:page}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:5px 8px;text-align:right;border-bottom:1px solid #d6e2dd;vertical-align:top}th{background:#114b3f;color:white}tr{break-inside:avoid}body{overflow-wrap:anywhere}footer{border-top:1px solid #bc9f66;margin-top:22px;padding-top:9px;color:#49655e;font-size:13px}</style>'+
    '<header><aside>'+ (draft?'טיוטה לבדיקה':'לשימוש פנימי')+'</aside><strong>BSD נדל״ן &nbsp; | &nbsp; '+esc(a.reference_code)+'</strong><h1>'+(kind==='finance'&&sections.project?'דוח אפס ראשוני':titles[kind])+'</h1>'+esc(a.title)+' &nbsp; · &nbsp; '+new Date().toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'})+'</header>'+html+
    '<footer>מקור פרטי הנכס • '+source(p)+'<br>דוח עבודה פנימי לפי הנתונים שנקלטו בכרטיס. יש לאמת מול מסמכי המקור.</footer></html>'};
}
module.exports={make,titles,diff};

