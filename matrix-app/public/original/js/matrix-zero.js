const E=(parent,tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;if(parent)parent.append(e);return e};
const b=(p,label,fn,primary=false)=>{const x=E(p,'button',label,primary?'btn primary':'btn');x.type='button';x.onclick=fn;return x};
const option=(p,v,l)=>{const x=E(p,'option',l);x.value=v;return x};
const fmt=v=>v!==null&&v!==undefined&&Number.isFinite(+v)?Number(v).toLocaleString('he-IL',{maximumFractionDigits:2}):'חסר';
const ils=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(+v)?fmt(v)+' ש״ח':'חסר';
const pct=v=>v===null||v===undefined?'לא ניתן לחשב':fmt(v)+'%';
async function api(path,data){
 const r=await fetch(path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store',credentials:'same-origin',redirect:'error'});
 if(r.status===401){location.replace('/');throw Error('נדרשת התחברות')};let result;try{result=await r.json()}catch{throw Error('לא התקבלה תשובה תקינה')};if(!r.ok)throw Error(result.error||'הפעולה נכשלה');return result;
}
const types={new_build:'הקמת בניין חדש',renewal:'התחדשות עירונית · פינוי בינוי'};
const kind={sale:'דירות יזם',garden:'דירות גן',roof:'פנטהאוז',owner:'דירות תמורה',commercial:'מסחר ומשרדים',extra:'חניה / תקבולים נוספים'};
const sourceLabels={planning:'תכנון וזכויות · מקור ותאריך',prices:'מחירי מכר · מקור ותאריך',costSource:'עלויות · מקור ותאריך',taxSource:'מיסוי ומע״מ · מקור ותאריך',financeSource:'מימון וערבויות · מקור ותאריך',agreement:'תמורות · מקור ההסכמות'};
const basisLabels={standardArea:'מ״ר דירות יזם רגילות',gardenHomeArea:'מ״ר דירות גן',roofHomeArea:'מ״ר פנטהאוז',roofOutsideArea:'מ״ר מרפסות גג',saleArea:'מ״ר דירות יזם',ownerArea:'מ״ר דירות תמורה',commercialArea:'מ״ר מסחר',balconyArea:'מ״ר מרפסות',core:'מ״ר ליבה',basement:'מ״ר מרתפים',yard:'מ״ר פיתוח',demolition:'מ״ר הריסה',rentUnits:'משקי בית × חודשים',families:'משקי בית',existing:'דירות קיימות',months:'חודשים',percentDirect:'% עלות בנייה ישירה',percentGross:'% מכר ברוטו'};
const numericKeys=new Set(['buildingCount','workMonths','accountMonths','parkingMachines','parkingLevyCount','ndtTests','months','totalHomes','existing','replacement','families','rentMonths','limitHomes']);
const optional=new Set(['buildingCount','workMonths','accountMonths','parkingMachines','openParkingArea','parkingLevyCount','ndtTests','plot','limitHomes','limitAbove','limitBelow','equity']);
const clone=x=>JSON.parse(JSON.stringify(x));
function table(p,heads){const shell=E(p,'div',undefined,'mz-scroll'),tbl=E(shell,'table',undefined,'mz-table'),head=E(E(tbl,'thead'),'tr');heads.forEach(x=>E(head,'th',x));return E(tbl,'tbody')}
function group(p,label,opened=false){const d=E(p,'details',undefined,'mz-section');d.open=opened;E(d,'summary',label);return E(d,'div',undefined,'mz-content')}
function input(p,label,value,fn,numeric=false,integer=false,asMoney=false){
 const shell=E(p,'label',undefined,'mz-field');E(shell,'span',label);
 const isMoney=numeric&&(asMoney||/ש״ח|₪|מחיר/.test(label));
 const holder=isMoney?E(shell,'div',undefined,'mz-money'):shell,x=E(holder,'input');
 x.type=isMoney?'text':numeric?'number':'text';
 if(numeric){if(!isMoney){x.min='0';x.step=integer?'1':'any'}x.inputMode='decimal'}else x.maxLength=500;
 const raw=()=>x.value.replaceAll(',','').replace(/\s/g,'');
 const display=()=>{const v=raw();if(v!==''&&Number.isFinite(+v))x.value=fmt(v)};
 x.value=value??'';if(isMoney){display();E(holder,'span','ש״ח','mz-currency');x.onblur=display;x.onfocus=()=>{x.value=raw()}}
 x.placeholder=numeric?'נדרש נתון':'מקור / תאריך';x.oninput=()=>fn(isMoney?raw():x.value);return x
}
function select(p,label,opts,value,fn){const shell=E(p,'label',undefined,'mz-field');E(shell,'span',label);const x=E(shell,'select');option(x,'','בחירה');for(const [v,l] of Object.entries(opts))option(x,v,l);x.value=value||'';x.onchange=()=>fn(x.value);return x}
function link(p,label,url){const x=E(p,'a',label,'btn');x.href=url;x.target='_blank';x.rel='noopener noreferrer';return x}
function style(){if(document.getElementById('matrixZeroStyle'))return;const s=E(document.head,'link');s.id='matrixZeroStyle';s.rel='stylesheet';s.href='/original/js/matrix-zero.css'}
export async function mount(host,selected='',hooks={}){
 style();const allowed=k=>!hooks.permissions||hooks.permissions.includes(k);let assets=[],ctx=null,model=null,current=null,requestId=null,pending=false,generation=0,calculated=null,changed=false,autoFields=[];
 const head=E(host,'div',undefined,'mz-card'),choose=E(head,'label',undefined,'mz-field');E(choose,'span','בחר נכס להפקת דוח אפס');const assetSel=E(choose,'select');option(assetSel,'','בחר נכס');
 const status=E(head,'p','','mz-help');status.role='status';
 const content=E(host,'div',undefined,'stack');
 function touch(){changed=true;if(model?.pricebookRevision)model.reviewedDefaults=false;if(current?.review)current.review.checked=false;refreshAuto();calculated=null;requestId=null;hooks.dirty?.(true);if(current?.save)current.save.disabled=true;if(current?.results)current.results.textContent='הנתונים השתנו. יש לחשב מחדש.'}
 function autoQty(k){
   const d=model?.data||{},rows=model?.mix||[],n=x=>x!==null&&x!==undefined&&String(x).trim()!==''&&Number.isFinite(+x)?+x:NaN;
   const qty=filter=>rows.filter(filter).reduce((a,x)=>a+n(x.count)*n(x.area),0),count=filter=>rows.filter(filter).reduce((a,x)=>a+n(x.count),0);
   const sales=x=>['sale','garden','roof'].includes(x.kind),owner=x=>x.kind==='owner';
   if(k==='once')return 1;if(k==='saleCount')return count(sales);if(k==='saleArea')return qty(sales);if(k==='ownerArea')return qty(owner);
   if(k==='builtOutside')return rows.filter(x=>x.outsideKind!=='garden').reduce((a,x)=>a+n(x.count)*n(x.outside),0);
   if(k==='appraisalUnits')return model.mode==='renewal'?n(d.existing):n(d.buildingCount);
   if(k==='landValue'){const c=model.costs.land||{};return n(c.qty)===0?0:n(c.qty)*n(c.rate)}
   return n(d[k]);
 }
 function refreshAuto(){for(const x of autoFields){const v=autoQty(x.base);x.tip.textContent='אוטומטי: '+(x.money?ils(v):fmt(v));x.input.placeholder=Number.isFinite(v)?fmt(v):'חסר בסיס';}}
 async function load(id){
   const token=++generation;content.replaceChildren();current=null;ctx=null;model=null;status.textContent='טוען נתונים שמורים מכרטיס הנכס…';if(!id){status.textContent='בחר נכס מהרשימה';return}
   try{const data=await api('/api/estate/'+id+'/zero');if(token!==generation||!host.isConnected)return;
     ctx=data;model=clone(ctx.model);if(ctx.previous?.current){model=clone(ctx.previous.model)}
     changed=false;hooks.dirty?.(false);calculated=null;requestId=null;status.textContent='פרטי הנכס נטענו · גרסת כרטיס '+ctx.asset.rev;render();
   }catch(e){if(token===generation)status.textContent=e.message}
 }
 function renderHistory(parent){const hist=E(parent,'div',undefined,'mz-card');E(hist,'h2','דוחות אפס שנשמרו בכרטיס');if(!ctx.history.length)E(hist,'p','טרם הופק דוח במרכז דוחות האפס.');for(const h of ctx.history){const row=E(hist,'div',undefined,'mz-history');E(row,'span',types[h.mode]+' · '+new Date(h.created_at).toLocaleString('he-IL')+' · רווח '+ils(h.profit));const url='/api/estate/'+ctx.asset.id+'/zero/'+h.id;link(row,'פתיחת דוח / הדפסה ל PDF',url);E(row,'span',h.drive_saved?'דרייב מאומת':'ממתין לשמירה בדרייב','mz-help');if(!h.drive_saved&&allowed('zero_drive'))b(row,'שמירה בדרייב',async()=>{const old=ctx.asset.id;status.textContent='בודק הרשאה ותיקיית יעד…';try{await api(url+'/drive',{});if(ctx?.asset.id!==old)return;h.drive_saved=true;status.textContent='הקובץ נשמר ואומת בדרייב';render()}catch(e){status.textContent=e.message}})}
 }
 function render(){
   if(!ctx)return;content.replaceChildren();current=null;autoFields=[];const a=ctx.asset;
   const top=E(content,'div',undefined,'mz-card');E(top,'h2',[a.code,a.title].filter(Boolean).join(' · '));E(top,'p',[a.city,a.street,a.house].filter(Boolean).join(' ')+' · גוש '+(a.block||'טרם אומת')+' · חלקה '+(a.parcel||'טרם אומתה'));E(top,'p','תוכנית: '+(ctx.sourceSummary.plan||'לא מתועדת')+' · '+ctx.sourceSummary.fileCount+' קבצים ברישום הנכס','mz-help');b(top,'פתיחת כרטיס הנכס',()=>hooks.openAsset?.(a.id));
   if(allowed('zero_view'))renderHistory(content);
   if(ctx.appraisals?.length){const originals=group(content,'דוחות שמאי ודוחות אפס מקוריים ברישום הדרייב',false);for(const f of ctx.appraisals){const row=E(originals,'div',undefined,'mz-history');E(row,'span',f.name);if(ctx.driveConfigured)link(row,'פתיחת קובץ מקורי','/api/estate/'+a.id+'/media/'+encodeURIComponent(f.id));else E(row,'span','נדרשת הרשאת דרייב','mz-help')}}
   if(a.market!=='IL'||a.currency!=='ILS'){E(top,'p','מחולל זה זמין כיום לפרויקטים בישראל בשקלים בלבד.','mz-alert');return}
   if(a.type==='renewal'&&a.subtype==='strengthen'){E(top,'p','סיווג הנכס הוא חיזוק ללא הריסה. השתמש במודל החיזוק הקיים בכרטיס הנכס. אין לחשב כפרויקט פינוי בינוי.','mz-alert');return}
   const sources=group(content,'נתוני מקור וזכויות שנקלטו מהכרטיס',false);
   if(ctx.sourceSummary.rights)E(sources,'p',ctx.sourceSummary.rights);
   if(ctx.sourceSummary.checkedAt)E(sources,'p','מועד סיכום רשויות: '+ctx.sourceSummary.checkedAt);
   for(const x of ctx.sourceSummary.authorityNotes||[])E(sources,'p',x,'mz-help');
   for(const f of ctx.sourceFacts||[])E(sources,'p',[f.title,f.metric,f.value,f.date,f.source].filter(Boolean).join(' · '));
   for(const [k,v] of Object.entries(ctx.origin))E(sources,'p',(ctx.fields[k]||k)+' · '+v,'mz-help');
   const controls=E(content,'div',undefined,'mz-card');E(controls,'h2','סוג הפרויקט');const grid=E(controls,'div',undefined,'mz-grid');
   select(grid,'מסלול חישוב',a.type==='renewal'?{renewal:types.renewal}:types,model.mode,v=>{if(changed&&!confirm('החלפת מסלול תחליף את סעיפי החישוב שטרם נשמרו. להמשיך?')){render();return}model=ctx.modeDefaults?.[v]?clone(ctx.modeDefaults[v]):{...clone(ctx.model),mode:v};if(!ctx.modeDefaults?.[v]&&v!==ctx.model.mode){model.mix=[];model.costs={};model.data={};model.flow=[];model.sources={};}touch();render()});
   E(controls,'p',ctx.pricebook?ctx.pricebook.label+' · '+ctx.pricebook.rateCount+' תעריפים. המחירון הוטען כברירת מחדל; כל ערך ניתן לתיקון. הכמויות משויכות לנכס הנבחר. שדה ריק מציין נתון חסר.':'לא נמצא מחירון הוצאות פעיל; יש להזין תעריפים ומקורות.','mz-help');
   if(ctx.pricebook&&model.mode)b(controls,'טעינת ברירות המחדל מחדש',()=>{if(!confirm('להחליף את התרחיש הפתוח בנתוני הכרטיס ובמחירון? השינויים בתרחיש הפתוח לא יישמרו.'))return;model=clone(ctx.modeDefaults?.[model.mode]||ctx.model);touch();render()});
   if(ctx.previous&&!ctx.previous.current)b(controls,'טעינת הדוח הקודם לעיון ועדכון',()=>{if(changed&&!confirm('להחליף את התרחיש הנוכחי?'))return;model=clone(ctx.previous.model);touch();render()});
   if(!model.mode)return;
   if(model.assumptions?.length){const reviewNotes=group(content,'הנחות ברירת מחדל והנתונים שיש לאמת',true);for(const n of model.assumptions)E(reviewNotes,'p',n,'mz-help')}
   const plan=group(content,'תוכנית, מצב קיים ותמורות',true),pg=E(plan,'div',undefined,'mz-grid');
   for(const [k,label] of Object.entries(ctx.fields)){
    if(model.mode!=='renewal'&&['existing','replacement','families','rentMonths'].includes(k)||['finance','guarantees','equity'].includes(k))continue;
    input(pg,label+(optional.has(k)?' (אם אומת)':''),model.data[k],v=>{model.data[k]=v;touch()},true,numericKeys.has(k))
   }
   if(model.mode==='renewal')input(plan,'הסבר להפרש או חריג בתמורות',model.exception,v=>{model.exception=v;touch()});
   const evidence=group(content,'מקורות ותאריכי אסמכתאות',true),eg=E(evidence,'div',undefined,'mz-grid');
   for(const [k,label] of Object.entries(sourceLabels)){if(k==='agreement'&&model.mode!=='renewal')continue;input(eg,label,model.sources[k],v=>{model.sources[k]=v;touch()})}
   const units=group(content,'תמהיל דירות, מסחר והכנסות',true);
   E(units,'p','שטח פנימי כולל ממ״ד. שטח חוץ בשדה נפרד. דירות תמורה אינן מניבות הכנסה. מחירי יחידה כוללים את שטח החוץ.','mz-help');
   const tb=table(units,['סוג','תיאור','כמות','שטח פנימי ליח׳','שטח חוץ ליח׳','סוג חוץ','בסיס מחיר','מחיר','מחיר חוץ למ״ר','מע״מ','מקור','']);
   function showUnits(){tb.replaceChildren();for(const [i,x] of model.mix.entries()){
    const tr=E(tb,'tr'),cell=()=>E(tr,'td'),change=(k,v)=>{x[k]=v;touch()};
    select(cell(),'סוג',model.mode==='renewal'?kind:Object.fromEntries(Object.entries(kind).filter(([k])=>k!=='owner')),x.kind,v=>{change('kind',v);showUnits()});
    input(cell(),'תיאור',x.label,v=>change('label',v));
    for(const [k,label] of [['count','כמות'],['area','שטח פנימי'],['outside','מרפסת']])input(cell(),label,x[k],v=>change(k,v),true,k==='count');
    select(cell(),'סוג חוץ',{balcony:'מרפסת',roof:'מרפסת גג',garden:'גינה'},x.outsideKind||'balcony',v=>change('outsideKind',v));const own=x.kind==='owner';
    if(own){for(let j=0;j<4;j++)E(cell(),'span','לא חל')}else{
      select(cell(),'בסיס מחיר',{sqm:'למ״ר',unit:'ליחידה'},x.priceMode,v=>{change('priceMode',v);showUnits()});input(cell(),'מחיר ש״ח',x.rate,v=>change('rate',v),true);if(x.priceMode==='unit')E(cell(),'span','כלול');else input(cell(),'מחיר חוץ ש״ח',x.outRate,v=>change('outRate',v),true);
      select(cell(),'מע״מ',{gross:'כולל',net:'לפני מע״מ',exempt:'פטור מאומת'},x.tax,v=>change('tax',v))
    }
    input(cell(),'מקור',x.source,v=>change('source',v));b(cell(),'הסרה',()=>{model.mix.splice(i,1);touch();showUnits()});
   }}
   showUnits();b(units,'הוספת קבוצת יחידות',()=>{model.mix.push({kind:'sale',label:'',count:'',area:'',outside:'',priceMode:'sqm',rate:'',outRate:'',tax:'',source:''});touch();showUnits()});
   for(const [label,items] of ctx.groups[model.mode]){
    const section=group(content,label,false);const t=table(section,['סעיף','כמות / בסיס לחישוב','מחיר ליח׳ / %','מקור והערות','פעולה']);
    const blank=[];
    for(const [k,name,basis] of items){const x=model.costs[k]??=( {} );const row=E(t,'tr');E(row,'td',name);const costCell=E(row,'td');const manual=['manual','percentManual'].includes(basis);let q;
     if(manual){q=input(costCell,basis==='manual'?'כמות / 1 לסכום כולל':'בסיס ש״ח למס',x.qty,v=>{x.qty=v;touch()},true);if(x.autoBasis){const tip=E(costCell,'div','','mz-auto');autoFields.push({base:x.autoBasis,tip,input:q,money:basis==='percentManual'});}}else E(costCell,'span',basisLabels[basis]||basis);
     const rate=input(E(row,'td'),basis.startsWith('percent')?'שיעור %':'מחיר ש״ח',x.rate,v=>{x.rate=v;if(!String(x.source||'').includes('עודכן ידנית'))x.source=String(x.source||'')+' · עודכן ידנית';src.value=x.source;touch()},true);
     const src=input(E(row,'td'),'מקור',x.source,v=>{x.source=v;touch()});const action=E(row,'td');if(!['sale','gardenHome','roofHome','owner','commercial','demolition','rent'].includes(k))b(action,'איפוס',()=>{if(manual){x.qty='0';q.value='0'}x.rate='0';rate.value='0';x.source='לא חל לפי בדיקת מפיק הדוח';src.value=x.source;touch()});blank.push({x,q,rate,manual,k})
    }
    b(section,'סימון סעיפים ריקים כלא חלים',()=>{if(!confirm('לרשום אפס בסעיפים ריקים בקבוצה זו בלבד? ודא שאכן אינם חלים. חישובי חובה יישארו בבקרה.'))return;for(const z of blank){if(['sale','gardenHome','roofHome','owner','commercial','demolition','rent'].includes(z.k))continue;if(z.manual&&!z.x.autoBasis&&String(z.x.qty??'').trim()===''&&String(z.x.rate??'').trim()===''){z.x.qty='0';z.q.value='0';z.x.rate='0';z.rate.value='0'}else if(String(z.x.rate??'').trim()===''){z.x.rate='0';z.rate.value='0'}}touch()})
   }
   const finance=group(content,'מימון, ערבויות והון עצמי',true),fg=E(finance,'div',undefined,'mz-grid');
   select(fg,'שיטת חישוב מימון',{benchmark:'אומדן לפי מחירון הרצליה',budget:'תקציב כולל',rate:'ריבית על אשראי ממוצע'},model.financeMode||'budget',v=>{model.financeMode=v;touch();render()});
   if(model.financeMode==='benchmark'){for(const [k,l] of [['financePct','מימון כאחוז מההוצאות לפני מימון'],['securityPct','בטחונות כאחוז מבנייה ישירה'],['guaranteePct','ערבות חוק מכר כאחוז מהמכר']])input(fg,l,model.data[k],v=>{model.data[k]=v;touch()},true)}
   else if(model.financeMode==='rate'){for(const [k,l] of [['avgLoan','יתרת אשראי ממוצעת ש״ח'],['annualRate','ריבית שנתית %'],['bankFees','עמלות בנק ש״ח']])input(fg,l,model.data[k],v=>{model.data[k]=v;touch()},true)}
   else input(fg,ctx.fields.finance,model.data.finance,v=>{model.data.finance=v;touch()},true,false,true);
   for(const k of (model.financeMode==='benchmark'?['equity']:['guarantees','equity']))input(fg,ctx.fields[k]+(k==='equity'?' (אם ידוע)':''),model.data[k],v=>{model.data[k]=v;touch()},true,false,true);
   E(finance,'p','במסלול ריבית, החישוב הוא יתרת אשראי ממוצעת כפול ריבית שנתית ומשך הפרויקט בשנים, בתוספת עמלות. ערבויות יש להזין רק אם אינן כלולות במימון.','mz-help');
   const flow=group(content,'תזרים רבעוני',false);E(flow,'p','אחוזי הוצאות והכנסות רבעוניים בנפרד, כל צד מסתכם ב 100%. ללא תזרים אין אומדן שיא אשראי.','mz-help');
   const flowTable=table(flow,['רבעון','אחוז הוצאה','אחוז הכנסה']);function showFlow(){flowTable.replaceChildren();model.flow.forEach((q,i)=>{const r=E(flowTable,'tr');E(r,'td',String(i+1));input(E(r,'td'),'הוצאה %',q.cost,v=>{q.cost=v;touch()},true);input(E(r,'td'),'הכנסה %',q.revenue,v=>{q.revenue=v;touch()},true)})}showFlow();
   b(flow,'יצירת רבעונים לפי תקופת הפרויקט',()=>{const n=Math.ceil(+model.data.months/3);if(!(n>0&&n<=60)){status.textContent='יש להזין תקופה תקינה';return}if(model.flow.length&&!confirm('להחליף את התזרים הקיים?'))return;model.flow=Array.from({length:n},()=>({cost:'',revenue:''}));touch();showFlow()});b(flow,'ללא תזרים בשלב זה',()=>{model.flow=[];touch();showFlow()});
   const actions=E(content,'div',undefined,'mz-card'),bar=E(actions,'div',undefined,'mz-toolbar');const results=E(actions,'div',undefined,'stack');
   let review;if(model.pricebookRevision){const label=E(actions,'label',undefined,'mz-review');review=E(label,'input');review.type='checkbox';review.checked=!!model.reviewedDefaults;E(label,'span','בדקתי את התעריפים, הכמויות, סעיפי האפס והנחות העבודה ואישרתי להפיק טיוטה');review.onchange=()=>{model.reviewedDefaults=review.checked;if(current?.save)current.save.disabled=!calculated?.ready||!review.checked;}}
   function costBreakdown(r){const section=group(results,r.ready?'פירוט ההוצאות המחושבות':'פירוט חלקי של הוצאות שניתן לחשב (לא סיכום כולל)',false);const t=table(section,['סעיף','כמות / בסיס','תעריף','עלות ש״ח','מקור']);for(const x of r.lines||[]){const tr=E(t,'tr');for(const v of [x.label,x.pct?ils(x.qty):fmt(x.qty),x.pct?pct(x.rate):ils(x.rate),ils(x.amount),x.source||'מקור כללי'])E(tr,'td',v)}}
   const calc=b(bar,'חישוב ובדיקת נתונים',async()=>{if(pending)return;pending=true;calc.disabled=true;save.disabled=true;results.textContent='מחשב ובודק נתונים…';const snap=JSON.stringify(model);try{const r=await api('/api/estate/'+a.id+'/zero/calculate',{rev:a.rev,model});if(!host.isConnected||ctx?.asset.id!==a.id||JSON.stringify(model)!==snap)return;calculated=r;results.replaceChildren();if(!r.ready){E(results,'h2','השלמת נתונים נדרשים');for(const x of r.errors)E(results,'p',x,'mz-alert');costBreakdown(r);return}
     const dg=E(results,'div',undefined,'mz-grid');for(const [label,v] of [['הכנסות כולל מע״מ',ils(r.d.gross)],['הכנסות נטו',ils(r.d.net)],['עלויות',ils(r.d.cost)],['רווח לפני מס',ils(r.d.profit)],['רווח על העלות',pct(r.d.onCost)],['רווח על ההכנסה',pct(r.d.margin)],['דירות יזם',fmt(r.d.saleCount)],['דירות תמורה',fmt(r.d.replacementCount)]]){const card=E(dg,'div',undefined,'mz-value');E(card,'span',label);E(card,'strong',v)}
     for(const w of r.warnings)E(results,'p',w,'mz-help');const sr=table(results,['תרחיש','הכנסות נטו','עלות','רווח','רווח על העלות']);for(const s of r.sensitivity){const tr=E(sr,'tr');for(const v of [s.delta===undefined?'מכר '+s.sales+'% | עלות '+s.cost+'%':'מחיר למ״ר '+ils(s.delta),ils(s.net),ils(s.total),ils(s.profit),pct(s.onCost)])E(tr,'td',v)}
     costBreakdown(r);save.disabled=!!review&&!review.checked;requestId=crypto.randomUUID();
   }catch(e){results.textContent=e.message}finally{pending=false;calc.disabled=false}},true);
   const save=b(bar,allowed('zero_drive')?'הפקה ושמירה בכרטיס ובדרייב':'הפקה ושמירה בכרטיס',async()=>{if(pending||!calculated?.ready||!requestId||review&&!review.checked)return;pending=true;save.disabled=true;calc.disabled=true;const payload={rev:a.rev,model:clone(model),request_id:requestId};try{const r=await api('/api/estate/'+a.id+'/zero/save',payload);changed=false;hooks.dirty?.(false);const url='/api/estate/'+a.id+'/zero/'+r.id;status.textContent='הדוח נשמר בכרטיס הנכס. בודק שמירה בדרייב…';link(bar,'פתיחת הדוח / הדפסה ל PDF',url);if(allowed('zero_drive')){try{await api(url+'/drive',{});status.textContent='הדוח נשמר בכרטיס ואומת בדרייב'}catch(e){status.textContent='הדוח נשמר בכרטיס. '+e.message}}else status.textContent='הדוח נשמר בכרטיס הנכס';const updated=await api('/api/estate/'+a.id+'/zero');if(ctx?.asset.id===a.id){ctx.history=updated.history;ctx.previous=updated.previous;render()}}catch(e){status.textContent=e.message;save.disabled=false}finally{pending=false;calc.disabled=false}},true);save.disabled=true;if(!allowed('zero_save'))save.hidden=true;current={save,results,review};refreshAuto();
   E(actions,'p','טיוטת בדיקת כדאיות מקצועית בלבד, לא דוח שמאי חתום. אפשר לפתוח את הדוח ולהדפיס ל PDF. ההעלאה לדרייב תלויה בהרשאה ייעודית.','mz-help')
 }
 assetSel.onchange=()=>{if(pending){assetSel.value=ctx?.asset.id||'';return}if(changed&&!confirm('הנתונים לא נשמרו. לעבור לנכס אחר?')){assetSel.value=ctx?.asset.id||'';return}load(assetSel.value)};
 try{assets=await api('/api/zero/assets');if(!host.isConnected)return;for(const x of assets)option(assetSel,x.id,[x.code,x.title].filter(Boolean).join(' · '));if(assets.some(x=>x.id===selected)){assetSel.value=selected;await load(selected)}else status.textContent='בחר נכס מהרשימה'}catch(e){status.textContent=e.message}
}
