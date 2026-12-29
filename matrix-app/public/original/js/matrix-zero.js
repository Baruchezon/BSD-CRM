import {mountProfessional,roleLinks,professionalPaths} from './matrix-professional-zero.js';
const E=(parent,tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;if(parent)parent.append(e);return e};
const b=(p,label,fn,primary=false)=>{const x=E(p,'button',label,primary?'btn primary':'btn');x.type='button';x.onclick=fn;return x};
const option=(p,v,l)=>{const x=E(p,'option',l);x.value=v;return x};
const fmt=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(+v)?Number(v).toLocaleString('he-IL',{maximumFractionDigits:2}):'חסר';
const ils=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(+v)?fmt(v)+' ש״ח':'חסר';
const pct=v=>v===null||v===undefined?'לא ניתן לחשב':fmt(v)+'%';
async function api(path,data){
 const r=await fetch(path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store',credentials:'same-origin',redirect:'error'});
 if(r.status===401){location.replace('/');throw Error('נדרשת התחברות')};let result;try{result=await r.json()}catch{throw Error('לא התקבלה תשובה תקינה')};if(!r.ok)throw Error(result.error||'הפעולה נכשלה');return result;
}
const types={valuation:'אומדן שווי דירה',income:'עסקת תשואה',new_build:'הקמת בניין חדש',renewal:'התחדשות עירונית · פינוי בינוי',strengthen:'התחדשות עירונית · חיזוק והרחבה'};
const kind={sale:'דירות יזם',garden:'דירות גן',roof:'פנטהאוז',owner:'דירות תמורה',commercial:'מסחר ומשרדים',extra:'חניה / תקבולים נוספים'};
const sourceLabels={planning:'תכנון וזכויות · מקור ותאריך',prices:'מחירי מכר · מקור ותאריך',costSource:'עלויות · מקור ותאריך',taxSource:'מיסוי ומע״מ · מקור ותאריך',financeSource:'מימון וערבויות · מקור ותאריך',agreement:'תמורות · מקור ההסכמות'};
const basisLabels={standardArea:'מ״ר דירות יזם רגילות',gardenHomeArea:'מ״ר דירות גן',roofHomeArea:'מ״ר פנטהאוז',roofOutsideArea:'מ״ר מרפסות גג',saleArea:'מ״ר דירות יזם',ownerArea:'מ״ר דירות תמורה',ownerExtension:'מ״ר הרחבה חדשה בלבד',commercialArea:'מ״ר מסחר',balconyArea:'מ״ר מרפסות',core:'מ״ר ליבה',basement:'מ״ר מרתפים',yard:'מ״ר פיתוח',demolition:'מ״ר הריסה',rentUnits:'משקי בית × חודשים',families:'משקי בית',existing:'דירות קיימות',months:'חודשים',percentDirect:'% עלות בנייה ישירה',percentGross:'% מכר ברוטו'};
const numericKeys=new Set(['buildingCount','workMonths','accountMonths','parkingMachines','parkingLevyCount','ndtTests','months','totalHomes','existing','replacement','families','rentMonths','limitHomes']);
const optional=new Set(['buildingCount','workMonths','accountMonths','parkingMachines','openParkingArea','parkingLevyCount','ndtTests','plot','limitHomes','limitAbove','limitBelow','equity']);
const clone=x=>JSON.parse(JSON.stringify(x));
const normalizeAssetTerm=x=>String(x??'').normalize('NFKC').toLocaleLowerCase('he-IL').replace(/[־–—]/g,'-').replace(/[^\p{L}\p{N}-]+/gu,' ').trim();
function filterAssets(assets,query,selected=''){
 const terms=normalizeAssetTerm(query).split(/\s+/).filter(Boolean);
 return assets.filter(a=>a.id===selected||terms.every(term=>{const hay=normalizeAssetTerm([a.id,a.code,a.title,a.city,a.street,a.house,a.block,a.parcel].filter(x=>x!==null&&x!==undefined).join(' '));return hay.includes(term)||hay.replaceAll('-','').includes(term.replaceAll('-',''))}));
}
function assetOptionLabel(a){
 const address=[a.street,a.house,a.city].filter(Boolean).join(' ');
 return [address||a.title,a.title&&a.title!==address&&address?a.title:'',a.code].filter(Boolean).join(' · ');
}
const empty=v=>v===undefined||v===null||String(v).trim()==='';
const acquisitionMarkers={land:'purchase_cost_not_included',broker:'purchase_brokerage_default_zero',purchase:'purchase_tax_not_included',better:'betterment_levy_not_included'};
const acquisitionDefaults={land:'עלות הרכישה לא נלקחה בחשבון — אפס זמני בלבד',broker:'ברירת מחדל לעריכה: תיווך רכישה 0 ש״ח, לא אומת הסכם תיווך',purchase:'ברירת מחדל זמנית: מס רכישה לא נלקח בחשבון; אין בכך פטור ממס',better:'היטל השבחה לא נלקח בחשבון — 0 ש״ח זמני בלבד; אין בכך פטור'};
function applyAcquisitionDefaults(model){
 if(!constructionMode(model.mode))return;
 model.costs??={};
 for(const [key,source] of Object.entries(acquisitionDefaults)){
  const item=model.costs[key]??={};
  if(!empty(item.rate))continue;
  if(key==='better'){
   if(!empty(item.qty)&&item.calculation!=='fixed')continue; // preserve incomplete historical percentage observations
   if(!empty(item.qty)&&Number(item.qty)!==1)continue;
   item.calculation='fixed';item.qty='1';
  }
  item.rate='0';
  if(empty(item.qty))item.qty=key==='land'?'1':'0';
  item.defaultAssumption=acquisitionMarkers[key];delete item.autoBasis;
  item.source=[item.source,source].filter(Boolean).join(' · ');
 }
}
function fieldInvalid(f){return !f||empty(f.value)||f.validity?.valid===false||f.dataset?.mzNumeric==='true'&&(!Number.isFinite(+f.value.replaceAll(',',''))||+f.value.replaceAll(',','')<0)}
function jumpField(f){
 if(!f)return;
 for(let p=f.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
 f.scrollIntoView({block:'center',inline:'nearest',behavior:'auto'});
 f.focus({preventScroll:true});
}
function errorFields(message,registry,ctx,model){
 const get=(...keys)=>keys.map(k=>registry.get(k)).filter(Boolean);
 const missing=(...keys)=>{const f=get(...keys);return f.filter(fieldInvalid).length?f.filter(fieldInvalid):f.slice(0,1)};
 if(message.startsWith('מימון חודשי:')){
  const match=message.match(/חודש\s+(\d+)/),i=match?+match[1]-1:-1;
  if(i>=0){
   const missingKeys=message.match(/בשדות (.+)$/)?.[1]?.split(/,\s*/).filter(k=>monthlyFields.some(([x])=>x===k));
   if(missingKeys?.length)return get(...missingKeys.map(k=>'monthly.rows.'+i+'.'+k));
   if(message.includes('משיכה ופירעון'))return get('monthly.rows.'+i+'.draw','monthly.rows.'+i+'.repay');
   if(message.includes('כפל ערבות'))return get('monthly.rows.'+i+'.guarantees');
   if(message.includes('פירעון עולה'))return get('monthly.rows.'+i+'.repay');
   if(message.includes('מסגרת האשראי'))return get('monthly.rows.'+i+'.draw','monthly.facilityLimit');
   return get('monthly.row.'+i);
  }
  if(message.includes('ללא כפל')||message.includes('אישור שהוצאות')||message.includes('הוצאות הפרויקט אינן כוללות')||message.includes('עלויות הפרויקט אינן כוללות')||message.includes('עלות הפרויקט בלוח אינה כוללת'))return get('monthly.costExcludesFinance');
  if(message.includes('מקור לתנאי האשראי'))return missing('monthly.source','source.financeSource');
  if(message.includes('בסיס יתרה ושיעור'))return missing('monthly.interestBasis','monthly.annualRate');
  if(message.includes('סכומי עמלות, ערבויות'))return missing('monthly.bankFees','monthly.guarantees','monthly.guaranteeMode');
  if(message.includes('ערבויות הכלולות בעמלות'))return get('monthly.guarantees');
  if(message.includes('מסגרת האשראי אינה תקינה'))return get('monthly.facilityLimit');
  if(message.includes('הון עצמי מתוכנן מפורש'))return get('data.equity');
  if(message.includes('מספר שורות')||message.includes('לוח חלקי'))return get('monthly.resize');
  if(message.includes('תקציב מימון או ערבויות ישן'))return message.includes(ctx.fields?.finance||'עלות מימון ועמלות')?get('data.finance'):get('data.guarantees');
  if(message.includes('סך הון עצמי'))return get('monthly.total.equity','data.equity');
  if(message.includes('סך עמלות'))return get('monthly.total.fees','monthly.bankFees');
  if(message.includes('סך ערבויות'))return get('monthly.total.guarantees','monthly.guarantees');
  if(message.includes('סך התקבולים'))return get('monthly.total.revenue');
  if(message.includes('סך עלויות'))return get('monthly.total.cost');
  if(message.includes('נותר חוב'))return get('monthly.total.repay','monthly.total.draw');
  return get('monthly.resize');
 }
 for(const [k,label] of Object.entries(ctx.fields||{}))if(message==='נתון חסר: '+label||message==='ערך לא תקין: '+label||message===label+' חייב להיות מספר שלם')return get('data.'+k);
 for(const [,rows] of ctx.groups?.[model.mode]||[])for(const [k,label] of rows){
  const names=[label,...(k==='land'?['עלות הרכישה','קרקע או זכות יזמית']:[]),...(k==='marketing'?['שיווק כאחוז מתקבולי נטו']:[])];
  if(names.some(x=>message.endsWith(': '+x))){
   if(message.startsWith('נדרש אימות זהות משלם'))return get('cost.'+k+'.payer');
   if(message.startsWith('נדרש מחיר חיובי'))return get('cost.'+k+'.rate');
   const item=model.costs?.[k]||{};if(k==='land'&&empty(item.rate))return get('cost.land.rate');if(item.autoBasis&&empty(item.qty))return get('cost.'+k+'.rate');return missing('cost.'+k+'.qty','cost.'+k+'.rate');
  }
 }
 for(const [k,label] of Object.entries({planning:'תכנון וזכויות',prices:'מחירי מכר',costSource:'עלויות',taxSource:'מיסוי ומע״מ',financeSource:'מימון'}))if(message==='נדרש מקור ותאריך: '+label)return get('source.'+k);
 if(message==='נדרש מקור להסכמות התמורה')return get('source.agreement');
 const m=message.match(/שורה\s+(\d+)/);
 if(m){const k='mix.'+(+m[1]-1)+'.';
  if(message.startsWith('תמהיל,'))return missing(...['kind','label','count','area','outside'].map(x=>k+x));
  if(message.includes('מחיר, בסיס מע״מ'))return missing(...['priceMode','rate','outRate','tax'].map(x=>k+x));
  if(message.includes('שטח פנימי קיים'))return missing(k+'existingArea',k+'source');
  if(message.includes('נימוק'))return get(k+'source');
  if(message.includes('סכום לא תקין'))return get(k+'rate');
 }
 const exact={
  'יש לבחור סוג פרויקט':['mode'],'יש להוסיף תמהיל יחידות תקין':['mix.add'],
  'סך הדירות בתמהיל אינו תואם לסך הדירות או דירות התמורה':['data.totalHomes','data.replacement'],
  'משך הפרויקט חייב להיות בין חודש ל 180 חודשים':['data.months'],'שיעור המע״מ אינו תקין':['data.vat'],
  'חודשי ביצוע חייבים להיות חיוביים ולא יותר ממשך הפרויקט':['data.workMonths'],'נדרש לפחות בניין מתוכנן אחד':['data.buildingCount'],
  'שטח פיתוח החצר אינו יכול לעלות על שטח המגרש':['data.yard'],'בדיקת עקביות פינוי, תמורות ותקופות':['data.existing','data.replacement','data.families','data.rentMonths','data.demolition'],
  'בחיזוק נדרש שימור כל הדירות הקיימות; יש לסווג פרויקט אחר אם אינן נשמרות':['data.replacement'],
  'יש לתעד את ההפרש בין דירות קיימות לדירות תמורה':['exception'],
  'חריגה מתקרת יחידות מאושרת':['data.limitHomes'],'חריגה משטח עילי מאושר':['data.limitAbove'],'חריגה משטח תת קרקעי מאושר':['data.limitBelow'],
  'יש להזין שטח שירות וליבה קיים ונשמר בנפרד משטח חדש, גם אם 0':['data.retainedCore'],
  'יש להפריד מרתפים נשמרים לעומת בנייה חדשה כאשר הוזנה תקרה כוללת':['data.retainedBelow'],
  'בחיזוק יש לציין אם תקרת השטח כוללת את המבנה הקיים ואת השירות הקיים; אין לערבב שטח חדש עם שטח כולל':['strengthPlanningScope'],
  'שטחי גינות בתמהיל עולים על שטח פיתוח חצר':['data.yard'],
  'מצב תמורה אינו תקין':['consideration.status'],'נדרש מקור לתמורה':['consideration.source'],
  'יש להזין תמורה במזומן ועלות נלווית נוספת, גם אם 0':['consideration.cash','consideration.extraCosts'],
  'שיטת מימון לא תקינה':['financeMode'],'נתוני מימון: יתרה ממוצעת, ריבית שנתית ועמלות':['data.avgLoan','data.annualRate','data.bankFees'],
  'שיעורי מימון וערבויות במחירון אינם תקינים':['data.financePct','data.securityPct','data.guaranteePct'],
  'נדרש בסיס מימון מפורט ומקור, סעיפים ייחודיים, שיעורים ובסיס בטחונות':['financeBaseSource','data.financePct','data.securityBase','data.securityPct','data.guaranteePct'],
  'נדרש תקציב חיזוק ושיפוץ חיובי עם מקור ותאריך':['cost.strength.rate','cost.strength.source'],
  'בסיס שיווק לא תקין':['marketingRevenueBasis'],
  'יש להזין שיעור שכר טרחה משפטי תקין':['legal.rate'],
  'יש להזין תשלומי רוכשים ומקדמות ששולמו ללא מע״מ, גם אם 0':['legal.buyerPayments','legal.advancePaid'],
  'נדרש בסיס שכר טרחה (ברוטו/נטו) והאם יחידות תמורה נוספות בעין נכללות בו':['legal.revenueBasis','legal.includeInKind'],
  'נדרש מקור חוזי ותאריך לשכר טרחה תלוי מכר':['legal.source'],
  'יש לציין אם תמורה נוספת והוצאותיה נכללות בבסיס המימון הנבחר':['consideration.financeAdditional']
 };
 return exact[message]?missing(...exact[message]):[];
}
function renderRequired(parent,errors,registry,ctx,model){
 for(const el of registry.values())el.removeAttribute('aria-invalid');
 if(!errors.length)return;
 E(parent,'h2','השלמת נתונים נדרשים');
 const list=E(parent,'ul',undefined,'mz-required-list');
 for(const message of errors){const li=E(list,'li'),fields=errorFields(message,registry,ctx,model);const display=message.startsWith('מימון חודשי:')?message.replace(/בשדות (.+)$/,(all,keys)=>'בשדות '+keys.split(/,\s*/).map(k=>monthlyFields.find(([x])=>x===k)?.[1]||k).join(', ')):message;
  for(const f of fields)if(f.tagName!=='BUTTON')f.setAttribute('aria-invalid','true');
  if(fields.length){E(li,'strong',display,'mz-required-message');for(const field of fields){const caption=field.closest?.('label')?.querySelector('span')?.textContent||field.textContent||'מעבר לשדה';const button=b(li,caption+' · מעבר לשדה',()=>jumpField(field));button.classList.add('mz-required-jump')}}
  else E(li,'span',display,'mz-required-message');
 }
}
const isRenewalMode=m=>['renewal','strengthen'].includes(m);
const constructionMode=m=>['new_build','renewal','strengthen'].includes(m);
function modesFor(a,ctx){
 if(a.type==='renewal')return a.subtype==='strengthen'?(ctx.pilotModes&&ctx.groups?.strengthen?{strengthen:types.strengthen}:{}):{renewal:types.renewal};
 if(a.type==='land'||!ctx.pilotModes)return {new_build:types.new_build};
 return a.type==='homeType'?{valuation:types.valuation,income:types.income,new_build:types.new_build}:{income:types.income,new_build:types.new_build};
}
function financeCostControls(p,model,groups,touch,track=(k,el)=>el){
 const list=E(p,'fieldset',undefined,'mz-finance-list');E(list,'legend','סעיפי עלות שנכללים בבסיס המימון');
 E(list,'p','בחר רק סעיפים שמוגדרים בהסכם, ללא מימון וערבויות שכבר נכללו. לא מסומנים סעיפים מראש.','mz-help');
 const items=Object.fromEntries(groups.flatMap(([,rows])=>rows.map(([k,label])=>[k,label])));
 for(const [k,label] of Object.entries(items)){
  const l=E(list,'label',undefined,'mz-review'),ch=E(l,'input');ch.type='checkbox';ch.checked=(model.financeCostKeys||[]).includes(k);E(l,'span',label);
  ch.onchange=()=>{const keys=new Set(model.financeCostKeys||[]);if(ch.checked)keys.add(k);else keys.delete(k);model.financeCostKeys=[...keys];touch()};
 }
 track('financeBaseSource',input(p,'מקור ותאריך · סעיפי בסיס המימון',model.financeBaseSource,v=>{model.financeBaseSource=v;touch()}));
}

const monthlyFields=[['revenue','תקבולי מכר נטו'],['cost','עלויות לפני מימון'],['equity','הון עצמי שהוזרם'],['draw','משיכת אשראי (קרן)'],['repay','החזר אשראי (קרן)'],['fees','עמלות בנק'],['guarantees','ערבויות נפרדות']];
function resizeMonthlyRows(rows,n){
 if(!Number.isInteger(n)||n<1||n>180)return null;
 const old=Array.isArray(rows)?rows:[];
 return Array.from({length:n},(_,i)=>old[i]??Object.fromEntries(monthlyFields.map(([k])=>[k,''])));
}
function monthlyInputTotals(rows){
 const list=Array.isArray(rows)?rows:[];
 return Object.fromEntries(monthlyFields.map(([k])=>{
  const values=list.map(row=>row?.[k]);
  const complete=list.length>0&&values.every(v=>!empty(v)&&/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(String(v).trim())&&Number.isFinite(+v)&&+v>=0&&+v<=1e12);
  return [k,complete?values.reduce((sum,x)=>sum+Math.round(+x*100),0)/100:null];
 }));
}
function monthlyFinanceControls(parent,grid,model,touch,track,clearRows,onRender,generalSourceField){
 const mf=model.monthlyFinance??={rows:[]};
 const set=(k,v)=>{mf[k]=v;touch()};
 track('monthly.interestBasis',select(grid,'בסיס חישוב ריבית חודשי',{opening:'יתרת פתיחה',average:'ממוצע יתרת פתיחה וסגירה',closing:'יתרת סגירה'},mf.interestBasis,v=>set('interestBasis',v)));
 const rate=track('monthly.annualRate',input(grid,'ריבית שנתית (%)',mf.annualRate,v=>set('annualRate',v),true));rate.max='100';
 track('monthly.bankFees',input(grid,'סך עמלות בנק לכל התקופה ש״ח',mf.bankFees,v=>set('bankFees',v),true,false,true));
 track('monthly.guaranteeMode',select(grid,'אופן חישוב ערבויות',{separate:'ערבויות נפרדות מעמלות',included:'ערבויות כלולות בעמלות הבנק'},mf.guaranteeMode,v=>{set('guaranteeMode',v);onRender()}));
 track('monthly.guarantees',input(grid,mf.guaranteeMode==='included'?'ערבויות נפרדות — להזין 0 אם כלולות בעמלות':'סך ערבויות נפרדות לכל התקופה ש״ח',mf.guarantees,v=>set('guarantees',v),true,false,true));
 track('monthly.facilityLimit',input(grid,'מסגרת אשראי מאושרת ש״ח (אם אומתה)',mf.facilityLimit,v=>set('facilityLimit',v),true,false,true));
 track('monthly.source',input(grid,'מקור ותאריך · תנאי מימון ותחזית',mf.source,v=>{const prior=mf.source;mf.source=v;model.sources??={};if(empty(model.sources.financeSource)||model.sources.financeSource===prior){model.sources.financeSource=v;if(generalSourceField)generalSourceField.value=v}touch()}));
 const review=E(grid,'label',undefined,'mz-review'),confirmCosts=track('monthly.costExcludesFinance',E(review,'input'));confirmCosts.type='checkbox';confirmCosts.checked=mf.costExcludesFinance===true;E(review,'span','אישרתי שעלויות הפרויקט בלוח אינן כוללות ריבית, עמלות וערבויות; אלו מחושבות בנפרד');confirmCosts.onchange=()=>set('costExcludesFinance',confirmCosts.checked);
 E(parent,'p','מסלול מפורט אופציונלי: יש להזין כל סכום חודשי בשקלים נטו, גם 0 מפורש; אין מילוי אוטומטי. ריבית שנתית חלקי 12 על בסיס היתרה שנבחרה, ללא חישוב יומי או ריבית דריבית אוטומטית.','mz-help');
 const legacy=E(parent,'div',undefined,'mz-grid');let legacyShown=false;
 for(const [k,l] of [['finance','תקציב מימון קודם'],['guarantees','ערבויות קודמות']]){
  const val=model.data[k];if(!empty(val)&&+val!==0){legacyShown=true;track('data.'+k,input(legacy,l+' ש״ח · אפס רק אם הוחלף בחישוב החודשי',val,v=>{model.data[k]=v;touch()},true,false,true));}
 }
 if(legacyShown)E(parent,'p','קיימים סכומים קודמים שאינם חלק מהמימון החודשי; יש ליישב במפורש כדי למנוע כפל.','mz-required-message');
 if(model.flow?.length)E(parent,'p','תזרים רבעוני קודם נשמר אך לא נכלל בחישוב החודשי. אין כפל תזרים.','mz-help');
 const shell=group(parent,'לוח תזרים חודשי',true),list=E(shell,'div',undefined,'stack'),summary=E(shell,'div',undefined,'mz-grid');
 summary.setAttribute('aria-live','polite');
 function totals(){
  summary.replaceChildren();const all=monthlyInputTotals(mf.rows);for(const [key,label] of monthlyFields){const c=track('monthly.total.'+key,E(summary,'div',undefined,'mz-value'));c.tabIndex=-1;E(c,'span','סה״כ '+label);E(c,'strong',all[key]===null?'טרם הושלם':ils(all[key]))}
 }
 function draw(){
  clearRows();list.replaceChildren();const n=Array.isArray(mf.rows)?mf.rows.length:0;E(list,'p','חודשים בלוח: '+n+' מתוך '+(model.data.months||'משך שטרם הוזן'),'mz-help');
  if(!n)E(list,'p','טרם הוגדר לוח חודשי. צור שורות ריקות בהתאם למשך הפרויקט.','mz-required-message');
  for(let i=0;i<n;i+=12){const section=group(list,'חודשים '+(i+1)+'–'+Math.min(i+12,n),i===0),tb=table(section,['חודש',...monthlyFields.map(x=>x[1]+' ש״ח')],'mz-edit-table mz-monthly-table');
   for(let j=i;j<Math.min(i+12,n);j++){const row=mf.rows[j],tr=track('monthly.row.'+j,E(tb,'tr'));tr.tabIndex=-1;E(tr,'td',String(j+1));for(const [k,label] of monthlyFields){track('monthly.rows.'+j+'.'+k,input(E(tr,'td'),label,row?.[k],v=>{if(!mf.rows[j]||typeof mf.rows[j]!=='object')mf.rows[j]={};mf.rows[j][k]=v;totals();touch()},true,false,true))}}
  }totals();
 }
 track('monthly.resize',b(shell,'יצירה / התאמה של שורות לפי חודשי הפרויקט',()=>{
  const n=+model.data.months,next=resizeMonthlyRows(mf.rows,n);
  if(!next){E(list,'p','נדרש משך של 1–180 חודשים שלמים.','mz-required-message');return}
  if((mf.rows||[]).length>n&&(mf.rows||[]).slice(n).some(row=>monthlyFields.some(([k])=>!empty(row?.[k])))&&!confirm('קיצור הלוח יסיר סכומים שהוזנו בחודשים שמעבר לתקופה. להמשיך?'))return;
  mf.rows=next;touch();draw();
 },true));draw();
 E(parent,'p','סכומי הלוח לעיל הם סכומי שדות שהוזנו בלבד. התאמה לסך הכנסות/הוצאות, פירעון קרן, יתרות מזומן וריבית תיבדק במנוע הפיננסי לפני שמירה.','mz-help');
}
function monthlyFundingResults(parent,r){
 if(!Array.isArray(r.monthlyFlow)||!r.monthlyFlow.length)return;
 const detail=group(parent,'תזרים חודשי ומימון · חישוב מאומת',false),heads=['חודש','הכנסות','עלויות','הון עצמי','משיכה','החזר קרן','עמלות','ערבויות','יתרת חוב פתיחה','יתרת חוב סגירה','ריבית','מזומן פתיחה','מזומן סגירה'];
 const result=r.d?.monthlyFunding;if(result){const g=E(detail,'div',undefined,'mz-grid');for(const [label,value] of [['ריבית מחושבת',ils(result.interestTotal)],['עמלות בנק',ils(result.bankFees)],['עלות מימון (ריבית ועמלות)',ils(result.finance)],['ערבויות נפרדות',ils(result.guarantees)],['שיא חוב',ils(result.peakDebt)],['מסגרת אשראי',result.facilityLimit===null?'טרם אומתה':ils(result.facilityLimit)],['יתרת חוב בסיום',ils(result.endingDebt)],['מזומן בסיום',ils(result.endingCash)]]){const c=E(g,'div',undefined,'mz-value');E(c,'span',label);E(c,'strong',value)}E(detail,'p','מקור: '+(result.source||'לא אומת')+' · ריבית שנתית '+pct(result.annualRate)+' · בסיס יתרה '+({opening:'פתיחה',average:'ממוצע פתיחה וסגירה',closing:'סגירה'}[result.interestBasis]||'לא אומת'),'mz-help')}
 E(detail,'p','הסכומים מחושבים לפי הלוח שנבחר. ההחזר והמשיכה הם קרן, אינם נחשבים לרווח או הוצאה נוספת. שיא חוב אינו אישור מסגרת בנק.','mz-help');
 const keys=['revenue','cost','equity','draw','repay','fees','guarantees','openingDebt','closingDebt','interest','openingCash','closingCash'];
 const tb=table(detail,heads,'mz-monthly-result');
 for(const x of r.monthlyFlow){const row=E(tb,'tr');E(row,'td',String(x.month));for(const key of keys)E(row,'td',ils(x[key]))}
}
function table(p,heads,extra=''){const shell=E(p,'div',undefined,'mz-scroll'),tbl=E(shell,'table',undefined,'mz-table '+extra),head=E(E(tbl,'thead'),'tr');heads.forEach(x=>E(head,'th',x));return E(tbl,'tbody')}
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
 if(x.dataset)x.dataset.mzNumeric=String(numeric);x.placeholder=numeric?'נדרש נתון':'מקור / תאריך';x.oninput=()=>fn(isMoney?raw():x.value);return x
}
function select(p,label,opts,value,fn){const shell=E(p,'label',undefined,'mz-field');E(shell,'span',label);const x=E(shell,'select');option(x,'','בחירה');for(const [v,l] of Object.entries(opts))option(x,v,l);x.value=value||'';x.onchange=()=>fn(x.value);return x}
// A method switch invalidates the old amount and source: a shekel rate must
// never silently become a percentage, nor can old credits augment fixed costs.
function switchLegalMethod(item,method){
 if(!['fixed','percent_residential_sales'].includes(method)||method===(item.calculation??'fixed'))return false;
 for(const k of ['qty','rate','source','autoBasis','revenueBasis','buyerPayments','advancePaid','includeInKind'])delete item[k];
 item.calculation=method;item.payer=method==='percent_residential_sales'?'buyer':'unknown';
 return true;
}
function legalMethodControls(cell,item,onChange,onRender){
 const method=item.calculation??'fixed';
 const field=select(cell,'שיטת שכר משפטי יזם',{fixed:'סכום קבוע / ידני',percent_residential_sales:'אחוז ממכר דירות יזם'},method,v=>{
  if(v===method)return;
  const hasEnteredValues=['qty','rate','source','autoBasis','revenueBasis','buyerPayments','advancePaid','includeInKind'].some(k=>item[k]!==undefined&&item[k]!==null&&String(item[k]).trim()!=='');
  if(!v||(hasEnteredValues&&!confirm('שינוי שיטת החישוב ינקה את נתוני סעיף שכר הטרחה הקודם. להמשיך?'))){field.value=method;return}
  if(switchLegalMethod(item,v)){onChange();onRender()}
 });
 return method;
}
function legalPercentControls(row,cell,item,touch,track=(k,el)=>el){
 E(cell,'p','מכר דירות יזם בלבד; ללא מסחר וללא דירות תמורה לדיירים.','mz-help');
 track('legal.revenueBasis',select(cell,'בסיס המכר',{gross:'ברוטו כולל מע״מ',net:'נטו ללא מע״מ'},item.revenueBasis,v=>{item.revenueBasis=v;touch()}));
 track('legal.includeInKind',select(cell,'יחידות תמורה נוספות בעין',{yes:'נכללות בבסיס החוזי',no:'אינן נכללות בבסיס החוזי'},typeof item.includeInKind==='boolean'?(item.includeInKind?'yes':'no'):'',v=>{if(v==='')delete item.includeInKind;else item.includeInKind=v==='yes';touch()}));
 const rateCell=E(row,'td');
 const rate=track('legal.rate',input(rateCell,'שיעור חוזי %',item.rate,v=>{item.rate=v;touch()},true));rate.max='100';
 track('legal.buyerPayments',input(rateCell,'תשלומי רוכשים ישירים נטו ש״ח',item.buyerPayments,v=>{item.buyerPayments=v;touch()},true));
 track('legal.advancePaid',input(rateCell,'מקדמות ששולמו נטו ש״ח',item.advancePaid,v=>{item.advancePaid=v;touch()},true));
 E(rateCell,'p','יש להזין גם 0 במפורש אם אומת שלא שולמו תשלומים. המקדמות כלולות בעלות, לא תוספת.','mz-help');
 const srcCell=E(row,'td');
 track('legal.source',input(srcCell,'חוזה ותאריך + אסמכתאות תשלום',item.source,v=>{item.source=v;touch()}));
 E(srcCell,'p','תשלומי רוכשים ישירים מקוזזים. יש לתעד את התשלומים ואת בסיס החישוב בהסכם.','mz-help');
 const action=E(row,'td');
 select(action,'מי משלם',{buyer:'היזם / הקונה',seller:'המוכר',unknown:'טרם אומת'},item.payer||'buyer',v=>{item.payer=v;touch()});
 E(action,'p','לא להזין את אותו השכר בסעיף משפטי אחר; אין כפל עם סכום קבוע.','mz-help');
}
function link(p,label,url){const x=E(p,'a',label,'btn');x.href=url;x.target='_blank';x.rel='noopener noreferrer';return x}
// Views refer to one immutable saved report; the server advertises short availability.
function generationStage(panel,stage,message=''){
 const labels={saving:'יוצר ושומר את הדוח לפי הנתונים שאומתו…',saved:'התקבל אישור שמירה במטריקס',drive:'מאמת שמירת עותק בדרייב…',done:'הפעולה הסתיימה',error:'לא התקבל אישור שמירה'};
 panel.hidden=false;panel.dataset.stage=stage;panel.replaceChildren();
 E(panel,'strong',labels[stage]||stage);if(['saving','drive'].includes(stage)){const progress=E(panel,'progress');progress.setAttribute('aria-label',labels[stage]);}
 if(message)E(panel,'p',message,'mz-help');
}
function lockGenerationControls(container){
 const controls=[...container.querySelectorAll('input,select,button,textarea')].map(el=>[el,el.disabled]);
 for(const [el] of controls)el.disabled=true;
 return ()=>{for(const [el,disabled] of controls)if(el.isConnected)el.disabled=disabled};
}
function reportViews(parent,url,hasShort,pdfAvailable=false){
 const views=E(parent,'div',undefined,'mz-report-views');
 link(views,'דוח מלא · צפייה / הדפסה',url);
 if(hasShort)link(views,'דוח מקוצר · צפייה / הדפסה',url+'?view=short');
 if(pdfAvailable){for(const [view,label] of [['full','מלא'],...(hasShort?[['short','מקוצר']]:[])]){link(views,'PDF '+label+' · צפייה',url+'?view='+view+'&format=pdf');link(views,'PDF '+label+' · הורדה',url+'?view='+view+'&format=pdf&download=1')}}
 if(!pdfAvailable)E(views,'p','PDF מוכן להורדה טרם זמין בשרת; ניתן לפתוח/להדפיס או לשמור PDF דרך הדפדפן','mz-help');return views;
}
function style(){if(document.getElementById('matrixZeroStyle'))return;const s=E(document.head,'link');s.id='matrixZeroStyle';s.rel='stylesheet';s.href='/original/js/matrix-zero.css'}
export async function mount(host,selected='',hooks={}){
 style();const allowed=k=>!hooks.permissions||hooks.permissions.includes(k);let assets=[],ctx=null,model=null,current=null,requestId=null,pending=false,generation=0,calculated=null,changed=false,autoFields=[],previewTimer=null;const fieldRegistry=new Map(),defaultedModels=new WeakSet();let mixGroup=null;let editorSnapshot=new Map();
 const paths=m=>{if(m?.professional?.schema==='professional-v1')return professionalPaths(m);const out=new Map();for(const [k,v] of Object.entries(m?.data||{}))if(!empty(v))out.set('data.'+k,v);for(const [i,row] of (m?.mix||[]).entries())for(const [k,v] of Object.entries(row||{}))if(!empty(v))out.set('mix.'+i+'.'+k,v);for(const [k,row] of Object.entries(m?.costs||{}))for(const [f,v] of Object.entries(row||{}))if(!empty(v))out.set('costs.'+k+'.'+f,v);for(const [k,v] of Object.entries(m?.sources||{}))if(v)out.set('sources.'+k,v);for(const k of ['financeMode','financeCostKeys','financeBaseSource','marketingRevenueBasis','consideration','flow','exception','strengthPlanningScope','monthlyFinance','assumptions'])if(!empty(m?.[k]))out.set(k,m[k]);return out};
 const resetEditor=()=>{editorSnapshot=new Map([...paths(model)].map(([k,v])=>[k,JSON.stringify(v)]))};
 function recordDirect(){if(!constructionMode(model?.mode))return;const current=paths(model),f=(model.independence??={policy:'source-purpose-v1',fields:{}}).fields??={};for(const k of Object.keys(f))if(!current.has(k))delete f[k];for(const [k,v] of current)if(editorSnapshot.get(k)!==JSON.stringify(v))f[k]={kind:'user',value:clone(v),at:new Date().toISOString()};resetEditor()}
 function reviewedPrior(v,id){const m=clone(v);delete m.recommendations;delete m.assumptions;delete m.pricebookRevision;delete m.reviewedDefaults;m.priorReportId=id;m.independence={policy:'source-purpose-v1',reviewedPrior:true,fields:Object.fromEntries([...paths(m)].map(([k,value])=>[k,{kind:'reviewed_prior',value:clone(value),at:new Date().toISOString()}]))};return m}
const track=(key,el)=>{fieldRegistry.set(key,el);return el};const fi=(key,...a)=>track(key,input(...a));const fs=(key,...a)=>track(key,select(...a));
 const head=E(host,'div',undefined,'mz-card'),choose=E(head,'label',undefined,'mz-field');E(choose,'span','בחר נכס לחישוב ודוחות');const assetSel=E(choose,'select');option(assetSel,'','בחר נכס');
 const status=E(head,'p','','mz-help');status.role='status';const fixedAsset=typeof hooks.fixedAsset==='string'&&hooks.fixedAsset?hooks.fixedAsset:null;
 let search=null,searchStatus=null;
 if(fixedAsset){assetSel.disabled=true;assetSel.setAttribute('aria-label','נכס קבוע מתוך כרטיס הנכס');}
 else{
  const searchBox=E(head,'label',undefined,'mz-field mz-asset-search');head.insertBefore(searchBox,choose);
  E(searchBox,'span','חיפוש נכס לפי כתובת, עיר או מספר תיק');search=E(searchBox,'input');search.type='search';search.placeholder='לדוגמה ויתקין 7 או RE1003';search.autocomplete='off';
  searchStatus=E(head,'p','','mz-help');head.insertBefore(searchStatus,status);searchStatus.setAttribute('aria-live','polite');
  search.oninput=()=>drawAssets(assetSel.value||ctx?.asset.id||'');
 }
 function drawAssets(keep=''){
  const scoped=assets.filter(a=>!fixedAsset||a.id===fixedAsset),matches=filterAssets(scoped,search?.value||''),visible=filterAssets(scoped,search?.value||'',keep);
  assetSel.replaceChildren();option(assetSel,'','בחר נכס');for(const a of visible)option(assetSel,a.id,assetOptionLabel(a));
  if(visible.some(a=>a.id===keep))assetSel.value=keep;
  if(searchStatus)searchStatus.textContent=search.value.trim()?(matches.length?matches.length+' נכסים נמצאו':'לא נמצאו נכסים')+(keep&&!matches.some(a=>a.id===keep)?' · הנכס הנבחר נשאר פתוח':''):'';
 }
 const savedViews=E(head,'div',undefined,'mz-saved-views');savedViews.hidden=true;
 function showSaved(url,hasShort,preferred='full'){savedViews.replaceChildren();if(!allowed('zero_view'))return;savedViews.hidden=false;savedViews.tabIndex=-1;E(savedViews,'strong','הדוח נשמר כגרסה אחת');reportViews(savedViews,url,hasShort,ctx?.pdfAvailable===true);E(savedViews,'p','נבחר דוח '+(preferred==='short'?'מקוצר':'מלא'),'mz-help');}
 const preview=E(host,'div','תוצאת חישוב תוצג לאחר השלמת נתוני היסוד.','mz-preview');preview.role='status';const content=E(host,'div',undefined,'stack');
 function schedulePreview(){clearTimeout(previewTimer);const token=generation;previewTimer=setTimeout(()=>{if(token!==generation||!host.isConnected||!ctx||!current?.calc)return;if(pending){schedulePreview();return}current.calc.click()},650)}
 function touch(){recordDirect();changed=true;if(model?.pricebookRevision)model.reviewedDefaults=false;if(current?.review)current.review.checked=false;refreshAuto();calculated=null;requestId=null;preview.textContent='מחשב מחדש…';hooks.dirty?.(true);if(current?.save)current.save.disabled=true;if(current?.saveShort)current.saveShort.disabled=true;if(current?.results)current.results.textContent='מחשב מחדש את הנתונים…';schedulePreview()}
 function autoQty(k){
   const d=model?.data||{},rows=model?.mix||[],n=x=>x!==null&&x!==undefined&&String(x).trim()!==''&&Number.isFinite(+x)?+x:NaN;
   const qty=filter=>rows.filter(filter).reduce((a,x)=>a+n(x.count)*n(x.area),0),count=filter=>rows.filter(filter).reduce((a,x)=>a+n(x.count),0);
   const sales=x=>['sale','garden','roof'].includes(x.kind),owner=x=>x.kind==='owner';
   if(k==='once')return 1;if(k==='saleCount')return count(sales);if(k==='saleArea')return qty(sales);if(k==='ownerArea')return qty(owner);
   if(k==='builtOutside')return rows.filter(x=>x.outsideKind!=='garden').reduce((a,x)=>a+n(x.count)*n(x.outside),0);
   if(k==='appraisalUnits')return isRenewalMode(model.mode)?n(d.existing):n(d.buildingCount);
   if(k==='landValue'){const c=model.costs.land||{};return n(c.qty)===0?0:n(c.qty)*n(c.rate)}
   return n(d[k]);
 }
 function refreshAuto(){for(const x of autoFields){const v=autoQty(x.base);x.tip.textContent='אוטומטי: '+(x.money?ils(v):fmt(v));x.input.placeholder=Number.isFinite(v)?fmt(v):'חסר בסיס';}}
 async function load(id){
   if(fixedAsset&&id!==fixedAsset){status.textContent='דוח זה מוגבל לנכס שנבחר בכרטיס';return}
   const token=++generation;savedViews.hidden=true;savedViews.replaceChildren();content.replaceChildren();current=null;ctx=null;model=null;preview.textContent='ממתין לנתוני הנכס';status.textContent='טוען נתונים שמורים מכרטיס הנכס…';if(!id){status.textContent='בחר נכס מהרשימה';return}
   try{const data=await api('/api/estate/'+id+'/zero');if(token!==generation||!host.isConnected)return;if(data.asset?.id!==id)throw Error('כרטיס הנכס לא תואם את הבקשה');
     ctx=data;model=clone(ctx.model);resetEditor();
     changed=false;hooks.dirty?.(false);calculated=null;requestId=null;status.textContent='פרטי הנכס נטענו · גרסת כרטיס '+ctx.asset.rev;render();if(allowed('zero_calculate'))schedulePreview();
   }catch(e){if(token===generation)status.textContent=e.message}
 }
 function renderHistory(parent){const hist=group(parent,'דוחות אפס שנוצרו · '+ctx.history.length,!!hooks.initialReports);if(!ctx.history.length)E(hist,'p','טרם הופק דוח במרכז הדוחות.');for(const h of ctx.history){const row=E(hist,'div',undefined,'mz-history');E(row,'span','גרסה '+h.version_no+' (נוצר · MATRIX) · '+types[h.mode]+' · '+new Date(h.created_at).toLocaleString('he-IL')+(h.mode==='income'?' · תשואה נטו '+pct(h.net_yield):h.mode==='valuation'?' · אומדן '+ils(h.estimate):' · רווח '+ils(h.profit)));const url='/api/estate/'+ctx.asset.id+'/zero/'+h.id;if(h.variants?.includes('full_explanation'))roleLinks(row,url,h.documentSet,E,link,ctx.pdfAvailable===true);else reportViews(row,url,h.has_short===true,ctx.pdfAvailable===true);if(allowed('zero_calculate') && (!constructionMode(h.mode)||h.variants?.includes('full_explanation')))b(row,'עריכת גרסה והפקת גרסה חדשה',async()=>{if(pending||!confirm('לטעון נתונים מגרסה קודמת כהנחות עבודה לעיון מחודש? אין להשתמש בדוח שמאי/אפס שהתקבל כדי לחשב דוח עצמאי.'))return;const old=ctx.asset.id;try{const v=await api(url+'/input');if(ctx?.asset.id!==old)return;model=reviewedPrior(v.model,h.id);resetEditor();touch();render();status.textContent='נטענה גרסה '+h.version_no+(v.current?'':' · כרטיס הנכס השתנה מאז; יש לאמת את ההנחות מחדש');schedulePreview()}catch(e){status.textContent=e.message}});E(row,'span',h.drive_saved?'דוח HTML מאומת בדרייב':'נשמר במטריקס · טרם נשמר בדרייב','mz-help');if(!h.drive_saved&&allowed('zero_drive')&&ctx.driveConfigured)b(row,'שמירה בדרייב',async()=>{const old=ctx.asset.id;status.textContent='בודק הרשאה ותיקיית יעד…';try{await api(url+'/drive',{});if(ctx?.asset.id!==old)return;h.drive_saved=true;status.textContent='הקובץ נשמר ואומת בדרייב';render()}catch(e){status.textContent=e.message}})}
 }
 function renderValuation(a){
  const card=E(content,'div',undefined,'mz-card');E(card,'h2','אומדן שווי דירה · עסקאות אמת');E(card,'p','השווה לפחות שלוש עסקאות סגורות ממקורות מזוהים. כל התאמה דורשת הסבר; אין מקדמים אוטומטיים.','mz-help');
  link(card,'מאגר עסקאות רשות המסים','https://www.gov.il/he/service/real_estate_information');link(card,'מחשבון מס שבח רשמי','https://www.gov.il/he/service/real_estate_selfshuma');
  const grid=E(card,'div',undefined,'mz-grid');for(const [k,l] of Object.entries(ctx.valuationFields))input(grid,l,model.data[k],v=>{model.data[k]=v;touch()},['area','askingPrice'].includes(k));
  const box=group(content,'עסקאות להשוואה',true),list=E(box,'div',undefined,'stack');
  function draw(){list.replaceChildren();for(const [i,x] of model.comparables.entries()){
    const r=E(list,'div',undefined,'mz-card');E(r,'h2','עסקה '+(i+1));const g=E(r,'div',undefined,'mz-grid');
    for(const [k,l,n] of [['id','מזהה עסקה',false],['address','כתובת',false],['asOf','תאריך YYYY-MM-DD',false],['price','מחיר ששולם ש״ח',true],['area','שטח מ״ר',true],['areaBasis','בסיס שטח זהה לנכס',false],['source','אסמכתא לעסקה',false],['weight','משקל יחסי 1–100',true],['justification','נימוק משקל',false]])input(g,l,x[k],v=>{x[k]=v;touch()},n);
    const l=E(r,'label',undefined,'mz-review'),ch=E(l,'input');ch.type='checkbox';ch.checked=x.closed===true;E(l,'span','עסקת מכר סגורה לפי אסמכתא, לא מחיר מודעה');ch.onchange=()=>{x.closed=ch.checked;touch()};
    const adjust=group(r,'התאמות שווי והמקור לכל התאמה',true),ag=E(adjust,'div',undefined,'mz-grid');x.adjustments??={};
    for(const [k,l] of Object.entries(ctx.valuationAdjustments)){const adj=x.adjustments[k]??={};const v=input(ag,l+' (%) עם סימן',adj.pct,v=>{adj.pct=v;touch()},true);v.removeAttribute('min');input(ag,'נימוק ומקור · '+l,adj.source,v=>{adj.source=v;touch()});}
    b(r,'הסרת עסקה',()=>{model.comparables.splice(i,1);touch();draw()});
  }}draw();b(box,'הוספת עסקה להשוואה',()=>{model.comparables.push({adjustments:{}});touch();draw()},true);
  const actions=E(content,'div',undefined,'mz-card'),bar=E(actions,'div',undefined,'mz-toolbar'),results=E(actions,'div',undefined,'stack');
  const calc=b(bar,'חישוב אומדן',async()=>{if(pending)return;pending=true;calc.disabled=true;save.disabled=true;const snap=JSON.stringify(model);results.textContent='מחשב…';try{const r=await api('/api/estate/'+a.id+'/zero/calculate',{rev:a.rev,model});if(!host.isConnected||ctx?.asset.id!==a.id||JSON.stringify(model)!==snap)return;calculated=r;results.replaceChildren();if(!r.ready){preview.textContent='חסרים נתונים לחישוב תקף';for(const e of r.errors)E(results,'p',e,'mz-alert');return}const d=r.d,g=E(results,'div',undefined,'mz-grid');preview.textContent='אומדן שווי: '+ils(d.estimate);for(const [l,v] of [['אומדן שווי',ils(d.estimate)],['טווח תחתון',ils(d.rangeLow)],['טווח עליון',ils(d.rangeHigh)],['פער מהמחיר המבוקש',ils(d.askGap)]]){const c=E(g,'div',undefined,'mz-value');E(c,'span',l);E(c,'strong',v)}for(const w of r.warnings)E(results,'p',w,'mz-help');requestId=crypto.randomUUID();save.disabled=false}catch(e){results.textContent=e.message;preview.textContent='החישוב לא הושלם'}finally{pending=false;calc.disabled=false}},true);
  const save=b(bar,'שמירת אומדן בכרטיס',async()=>{if(pending||!calculated?.ready||!requestId)return;pending=true;save.disabled=true;try{const r=await api('/api/estate/'+a.id+'/zero/save',{rev:a.rev,model:clone(model),request_id:requestId});changed=false;hooks.dirty?.(false);const url='/api/estate/'+a.id+'/zero/'+r.id;showSaved(url,r.variants?.includes('short')===true);status.textContent='אומדן נשמר בכרטיס';if(allowed('zero_drive')&&ctx.driveConfigured)try{await api(url+'/drive',{});status.textContent='אומדן נשמר ואומת בדרייב'}catch(e){status.textContent='אומדן נשמר בכרטיס. '+e.message}const updated=await api('/api/estate/'+a.id+'/zero');if(ctx?.asset.id===a.id){ctx.history=updated.history;render()}}catch(e){status.textContent=e.message;save.disabled=false}finally{pending=false}},true);
  save.disabled=true;save.hidden=!allowed('zero_save');current={save,results,calc};
 }
 function renderIncome(a){
   const card=E(content,'div',undefined,'mz-card');E(card,'h2','עסקת תשואה · מה באמת מקבל הקונה?');
   E(card,'p','הזן נתונים על בסיס אחיד ללא מע״מ בר קיזוז. 0 רק כאשר אומת שאינו חל.','mz-help');
   const g=E(card,'div',undefined,'mz-grid');select(g,'סוג נכס מניב',ctx.incomeKinds,model.propertyKind,v=>{model.propertyKind=v;touch()});
   for(const [k,l] of Object.entries(ctx.incomeFields))input(g,l,model.data[k],v=>{model.data[k]=v;touch()},true,false,l.includes('₪'));
   const lease=group(content,'שכירות ותפוסה',true);E(lease,'p','קבץ יחידות עם אותו שטח ושכירות. מחיר חודשי ליחידה מושכרת בלבד.','mz-help');
   const list=E(lease,'div',undefined,'stack');
   function draw(){list.replaceChildren();for(const [i,x] of model.rentRoll.entries()){
     const row=E(list,'div',undefined,'mz-card'),grid=E(row,'div',undefined,'mz-grid');
     for(const [k,l,n] of [['label','שם קבוצה',false],['count','כמות יחידות',true],['leased','מושכרות',true],['area','מ״ר ליחידה',true],['monthlyRent','שכירות חודשית ש״ח',true],['marketRent','שכירות שוק חודשית ש״ח (אופציונלי)',true],['expiry','סיום חוזה',false],['source','מקור ותאריך',false]])input(grid,l,x[k],v=>{x[k]=v;touch()},n);
     b(row,'הסרת קבוצה',()=>{model.rentRoll.splice(i,1);touch();draw()});
   }}draw();b(lease,'הוספת קבוצת יחידות',()=>{model.rentRoll.push({});touch();draw()},true);
   const evidence=group(content,'מקורות, זכויות וממצאי חקר',false),eg=E(evidence,'div',undefined,'mz-grid');
   for(const [k,l] of Object.entries(ctx.incomeSourceFields))input(eg,l,model.sources[k],v=>{model.sources[k]=v;touch()});
   input(eg,'טענת המוכר',model.planningClaim,v=>{model.planningClaim=v;touch()});input(eg,'ממצאי חקר ממקור עצמאי',model.planningVerified,v=>{model.planningVerified=v;touch()});
   select(eg,'זכויות נוספות',{unknown:'טרם נבדק',none:'לא נמצאו לפי המקור',potential:'טעון אימות',verified:'מתועדות לפי אסמכתא'},model.rightsStatus,v=>{model.rightsStatus=v;touch()});
   input(eg,'אסמכתא לזכויות ותאריך',model.rightsSource,v=>{model.rightsSource=v;touch()});
   input(eg,'הערות',model.remarks,v=>{model.remarks=v;touch()});
   const actions=E(content,'div',undefined,'mz-card'),bar=E(actions,'div',undefined,'mz-toolbar'),results=E(actions,'div',undefined,'stack');
   const calc=b(bar,'חישוב תשואה',async()=>{if(pending)return;pending=true;calc.disabled=true;save.disabled=true;results.textContent='מחשב…';const snap=JSON.stringify(model);
    try{const r=await api('/api/estate/'+a.id+'/zero/calculate',{rev:a.rev,model});if(!host.isConnected||ctx?.asset.id!==a.id||JSON.stringify(model)!==snap)return;
     calculated=r;results.replaceChildren();if(!r.ready){preview.textContent='חסרים נתונים לחישוב תקף';for(const x of r.errors)E(results,'p',x,'mz-alert');return}
     const d=r.d,grid=E(results,'div',undefined,'mz-grid');preview.textContent='תשואה נטו: '+pct(d.netYield);
     for(const [l,v] of [['עלות כוללת לקונה',ils(d.allIn)],['תפוסה',pct(d.occupancy)],['הכנסה שנתית',ils(d.gross)],['NOI',ils(d.noi)],['תשואת קונה נטו',pct(d.netYield)],['אחרי רזרבה',pct(d.netYieldAfterReserve)],['ברוטו ממחיר מבוקש',pct(d.grossYieldPrice)],['תשואה היסטורית ברוטו',pct(d.sellerHistoricalYield)],['תשואה מדווחת',pct(d.sellerClaim)],['מחיר מרבי לפי יעד',ils(d.targetMaxPrice)],['תשואה על הון לאחר חוב',pct(d.cashOnCash)]]){const c=E(grid,'div',undefined,'mz-value');E(c,'span',l);E(c,'strong',v)}
     E(results,'p',d.incomeBasis,'mz-help');for(const w of r.warnings)E(results,'p',w,'mz-help');const t=table(results,['הכנסה %','הוצאה %','NOI','תשואה נטו']);for(const x of r.sensitivity){const row=E(t,'tr');for(const v of [pct(x.rent),pct(x.expense),ils(x.noi),pct(x.netYield)])E(row,'td',v)}
     requestId=crypto.randomUUID();save.disabled=false;
    }catch(e){results.textContent=e.message;preview.textContent='החישוב לא הושלם'}finally{pending=false;calc.disabled=false}},true);
   const save=b(bar,'הפקת דוח תשואה ושמירה',async()=>{if(pending||!calculated?.ready||!requestId)return;pending=true;save.disabled=true;calc.disabled=true;
    try{const r=await api('/api/estate/'+a.id+'/zero/save',{rev:a.rev,model:clone(model),request_id:requestId});changed=false;hooks.dirty?.(false);const url='/api/estate/'+a.id+'/zero/'+r.id;showSaved(url,r.variants?.includes('short')===true);status.textContent='הדוח נשמר בכרטיס';if(allowed('zero_drive')&&ctx.driveConfigured)try{await api(url+'/drive',{});status.textContent='הדוח נשמר ואומת בדרייב'}catch(e){status.textContent='הדוח נשמר בכרטיס. '+e.message}const updated=await api('/api/estate/'+a.id+'/zero');if(ctx?.asset.id===a.id){ctx.history=updated.history;ctx.previous=updated.previous;render()}}catch(e){status.textContent=e.message;save.disabled=false}finally{pending=false;calc.disabled=false}},true);
   save.disabled=true;save.hidden=!allowed('zero_save');current={save,results,calc};
 }
 function render(){
   if(!ctx)return;content.replaceChildren();current=null;autoFields=[];fieldRegistry.clear();mixGroup=null;if(!defaultedModels.has(model)){if(!model.professional)applyAcquisitionDefaults(model);defaultedModels.add(model)}const a=ctx.asset;
   const top=E(content,'div',undefined,'mz-card');E(top,'h2',[a.code,a.title].filter(Boolean).join(' · '));E(top,'p',[a.city,a.street,a.house].filter(Boolean).join(' ')+' · גוש '+(a.block||'טרם אומת')+' · חלקה '+(a.parcel||'טרם אומתה'));E(top,'p','תוכנית: '+(ctx.sourceSummary.plan||'לא מתועדת')+' · '+ctx.sourceSummary.fileCount+' קבצים ברישום הנכס','mz-help');b(top,'פתיחת כרטיס הנכס',()=>hooks.openAsset?.(a.id));if(constructionMode(model.mode)&&ctx.professionalAvailable!==true)b(top,'תמהיל דירות',()=>{if(mixGroup){mixGroup.parentElement.open=true;jumpField(fieldRegistry.get('mix.0.kind')||fieldRegistry.get('mix.add'))}});
   if(allowed('zero_view'))renderHistory(content);
    {const originals=group(content,'דוחות שמאי ודוחות אפס מקוריים',!!hooks.initialReports);if(!ctx.appraisals?.length)E(originals,'p','לא נמצאו דוחות מקור ברישום הנכס','mz-help');for(const f of ctx.appraisals||[]){const row=E(originals,'div',undefined,'mz-history');const provenance=f.origin==='received'||f.provenance==='received'||f.provenance?.origin==='received'?'התקבל':f.origin==='generated'||f.provenance==='generated'||f.provenance?.origin==='generated'?'נוצר':'מקור לא אומת';E(row,'span',f.name+' ('+provenance+' · Google Drive)'+(f.verifiedType?' · '+f.verifiedType:'')+' · '+(f.versionVerified===true&&f.version?f.version:'גרסה לא תועדה')+((f.sourceDate||f.documentDate)?' · '+(f.sourceDate||f.documentDate):'')+(f.sourceName?' · '+f.sourceName:''));if(f.id&&hooks.permissions){if(allowed('zero_view')&&ctx.driveConfigured)link(row,'פתיחת קובץ מקורי','/api/estate/'+a.id+'/media/'+encodeURIComponent(f.id));else E(row,'span','אין הרשאת קובץ מקור','mz-help')}else if(f.id)link(row,'פתיחת קובץ מקורי בדרייב','https://drive.google.com/file/d/'+encodeURIComponent(f.id)+'/view');else E(row,'span','קובץ המקור אינו זמין','mz-help')}}
   if(a.market!=='IL'||a.currency!=='ILS'){E(top,'p','מחולל זה זמין כיום לפרויקטים בישראל בשקלים בלבד.','mz-alert');return}
   if(a.type==='renewal'&&a.subtype==='strengthen'&&!modesFor(a,ctx).strengthen){E(top,'p','מסלול חיזוק ללא הריסה אינו זמין בהרשאה זו. אין לחשב אותו כפינוי בינוי.','mz-alert');return}
   const sources=group(content,'נתוני מקור וזכויות שנקלטו מהכרטיס',false);
   if(ctx.sourceSummary.rights)E(sources,'p',ctx.sourceSummary.rights);
   if(ctx.sourceSummary.checkedAt)E(sources,'p','מועד סיכום רשויות: '+ctx.sourceSummary.checkedAt);
   for(const x of ctx.sourceSummary.authorityNotes||[])E(sources,'p',x,'mz-help');
   for(const f of ctx.sourceFacts||[])E(sources,'p',[f.title,f.metric,f.value,f.date,f.source].filter(Boolean).join(' · '));
   for(const [k,v] of Object.entries(ctx.origin))E(sources,'p',(ctx.fields[k]||k)+' · '+v,'mz-help');
   const controls=E(content,'div',undefined,'mz-card');E(controls,'h2','נתוני יסוד לדוח אפס');if(constructionMode(model.mode))E(controls,'small','גרסה אחת · ארבעה מסמכים','mz-help');const grid=E(controls,'div',undefined,'mz-grid');
   fs('mode',grid,'מסלול חישוב',modesFor(a,ctx),model.mode,v=>{if(pending){const field=fieldRegistry.get('mode');if(field)field.value=model.mode;return}if(changed&&!confirm('החלפת מסלול תחליף את סעיפי החישוב שטרם נשמרו. להמשיך?')){render();return}model=ctx.modeDefaults?.[v]?clone(ctx.modeDefaults[v]):{...clone(ctx.model),mode:v};if(!ctx.modeDefaults?.[v]&&v!==ctx.model.mode){model.mix=[];model.costs={};model.data={};model.flow=[];model.sources={};}resetEditor();touch();render()});
   if(constructionMode(model.mode)&&ctx.professionalAvailable!==true)E(controls,'p',model.mode==='strengthen'?'חיזוק ללא הריסה: לא מוחל מחירון הריסה ובנייה. יש לאמת עלויות ושטחים.':ctx.pricebook?ctx.pricebook.label+' · '+ctx.pricebook.rateCount+' תעריפים. המחירון הוטען כברירת מחדל; כל ערך ניתן לתיקון. הכמויות משויכות לנכס הנבחר. שדה ריק מציין נתון חסר.':'מחירון לא הוזן אוטומטית משום שמקור התעריפים לא אומת כעצמאי; יש להזין תעריפים ומקורות. נתונים שמוזנים כעת יסומנו כהנחות עבודה.','mz-help');
   if(!constructionMode(model.mode)&&ctx.pricebook&&model.mode!=='strengthen')b(controls,'טעינת ברירות המחדל מחדש',()=>{if(!confirm('להחליף את התרחיש הפתוח בנתוני הכרטיס ובמחירון? השינויים בתרחיש הפתוח לא יישמרו.'))return;model=clone(ctx.modeDefaults?.[model.mode]||ctx.model);resetEditor();touch();render()});
   if(ctx.previous)E(controls,'p','גרסאות קודמות שמורות לעיון; לא יוזנו אוטומטית לחישוב חדש.','mz-help');
   if(!model.mode)return;if(!modesFor(a,ctx)[model.mode]){E(controls,'p','המסלול אינו מתאים לסיווג הנכס או להרשאה; בחר מסלול תואם.','mz-alert');return}
   if(model.mode==='income'){renderIncome(a);return;}
   if(model.mode==='valuation'){renderValuation(a);return;}
   if(constructionMode(model.mode)){
     if(ctx.professionalAvailable!==true){E(content,'p','מנוע דוח אפס מקצועי אינו זמין בהרשאה או בשרת זה. גרסאות שמורות זמינות לעיון, אך אין להפיק דוח חדש באמצעות המנוע הקודם.','mz-alert');return}
     if(!allowed('zero_calculate'))return;
     const form=E(content,'div',undefined,'stack');
     const editor=mountProfessional(form,ctx,model,{E,b,group,api,link,allowed,allowedModes:modesFor(a,ctx),onBusy:v=>{pending=v},lock:lockGenerationControls,dirty:v=>{changed=v;hooks.dirty?.(v)},onSaved:r=>{status.textContent='גרסת דוח אפס מקצועית נשמרה בכרטיס · '+(r.documentSet?.verified??0)+' מתוך 4 PDF אומתו';changed=false;hooks.dirty?.(false)}});
     b(top,'תמהיל דירות',()=>editor.openMix());return;
   }
   const requiredSummary=E(content,'section',undefined,'mz-card mz-required-summary');requiredSummary.hidden=true;requiredSummary.setAttribute('aria-live','polite');
   if(model.assumptions?.length){const reviewNotes=group(content,'הנחות ברירת מחדל והנתונים שיש לאמת',true);for(const n of model.assumptions)E(reviewNotes,'p',n,'mz-help')}
   const keyInputs=group(content,'נתוני יסוד מרכזיים · ניתן לערוך לפני הפקה',true),kg=E(keyInputs,'div',undefined,'mz-grid');
   E(keyInputs,'p','רק מקור עצמאי מזוהה יוזן אוטומטית. הזנת מחיר כאן נרשמת כהנחת עבודה שלך; כל שינוי מחושב מחדש אוטומטית.','mz-help');
   const rec=ctx.modeDefaults?.[model.mode]||ctx.model;
   if(!model.recommendations)model.recommendations={costs:Object.fromEntries(Object.entries(rec.costs||{}).map(([k,x])=>[k,{rate:x.rate??null,qty:x.qty??null,source:x.source||''}])),mix:(rec.mix||[]).map(x=>({label:x.label,rate:x.rate??null,source:x.source||''}))};
   const recommended=model.recommendations;
   for(const [k,l] of [['sale','עלות בניית דירות רגילות למ״ר'],['owner','עלות בניית דירות תמורה למ״ר'],['commercial','עלות בניית מסחר למ״ר']]){
     if(k==='owner'&&!isRenewalMode(model.mode))continue;
     const item=model.costs[k]??={};
     const box=E(kg,'div',undefined,'mz-input-group');const field=input(box,l+' ש״ח',item.rate,v=>{item.rate=v;item.source=(String(item.source||'').replace(' · עודכן ידנית','')||'נתון שהוזן')+' · עודכן ידנית';touch()},true);
     field.addEventListener('change',()=>{render();schedulePreview()});
     const baseline=recommended.costs?.[k];E(box,'p','מוצע במקור: '+ils(baseline?.rate)+' · '+(baseline?.source||'אין מקור'), 'mz-help');
   }
   for(const [i,x] of model.mix.entries())if(['sale','garden','roof','commercial'].includes(x.kind)){
     const box=E(kg,'div',undefined,'mz-input-group');const field=input(box,'מחיר מכר '+(x.label||'קבוצה '+(i+1))+' '+(x.priceMode==='unit'?'ליחידה':'למ״ר')+' ש״ח',x.rate,v=>{x.rate=v;if(!String(x.source||'').includes('עודכן ידנית'))x.source=(String(x.source||'')||'נתון שהוזן')+' · עודכן ידנית';touch()},true);field.addEventListener('change',()=>{render();schedulePreview()});
     const orig=recommended.mix?.[i];E(box,'p','מוצע במקור: '+ils(orig?.rate)+' · '+(orig?.source||'אין מקור'),'mz-help');
   }
   const plan=group(content,'תוכנית, מצב קיים ותמורות',true),pg=E(plan,'div',undefined,'mz-grid');
   for(const [k,label] of Object.entries(ctx.fields)){
    if(!isRenewalMode(model.mode)&&['existing','replacement','families','rentMonths'].includes(k)||['finance','guarantees','equity'].includes(k))continue;
    fi('data.'+k,pg,(model.mode==='strengthen'?({core:'ליבה ושירות עילי חדש לביצוע',basement:'מרתף חדש לביצוע',totalHomes:'סה״כ דירות לאחר הרחבה',replacement:'דירות נשמרות לאחר הרחבה'}[k]||label):label)+(optional.has(k)?' (אם אומת)':''),model.data[k],v=>{model.data[k]=v;touch()},true,numericKeys.has(k))
   }
   if(model.mode==='strengthen'){
    E(plan,'p','חיזוק: יש להפריד את השטח הקיים שנשמר מהשטח החדש לביצוע. הזן רק שטחים חדשים בעלויות הבנייה; זכויות כוללות נבדקות מול השטח הקיים והחדש יחד.','mz-help');
    fi('data.retainedCore',pg,'שטח ליבה ושירות קיים שנשמר (מ״ר)',model.data.retainedCore,v=>{model.data.retainedCore=v;touch()},true);
    fi('data.retainedBelow',pg,'שטח מרתף קיים שנשמר (מ״ר)',model.data.retainedBelow,v=>{model.data.retainedBelow=v;touch()},true);
    fs('strengthPlanningScope',pg,'בסיס תקרת שטח עילי',{total_including_retained:'כוללת גם שטחים קיימים שנשמרו'},model.strengthPlanningScope,v=>{model.strengthPlanningScope=v;touch()});
   }
   if(isRenewalMode(model.mode))fi('exception',plan,'הסבר להפרש או חריג בתמורות',model.exception,v=>{model.exception=v;touch()});
   const evidence=group(content,'מקורות ותאריכי אסמכתאות',true),eg=E(evidence,'div',undefined,'mz-grid');
   for(const [k,label] of Object.entries(sourceLabels)){if(k==='agreement'&&!isRenewalMode(model.mode))continue;fi('source.'+k,eg,label,model.sources[k],v=>{model.sources[k]=v;touch()})}
   const units=group(content,'תמהיל דירות, מסחר והכנסות',true);mixGroup=units;E(units,'p',model.mix.length?'נתוני התמהיל מוצגים עם מקורם. אומדן או נתון שהוזן אינם אישור תכנוני.':'לא נמצא תמהיל דירות מאומת. יש להשלים לפי תוכניות או אסמכתא.',model.mix.length?'mz-help':'mz-required-message');
   E(units,'p','שטח פנימי כולל ממ״ד. שטח חוץ בשדה נפרד. דירות תמורה אינן מניבות הכנסה. מחירי יחידה כוללים את שטח החוץ.','mz-help');
   const tb=table(units,['סוג','תיאור','כמות','שטח פנימי ליח׳','שטח חוץ ליח׳','סוג חוץ','בסיס מחיר','מחיר','מחיר חוץ למ״ר','מע״מ','מקור',''],'mz-edit-table');
   function showUnits(){for(const key of fieldRegistry.keys())if(key.startsWith('mix.')&&key!=='mix.add')fieldRegistry.delete(key);tb.replaceChildren();for(const [i,x] of model.mix.entries()){
    const tr=E(tb,'tr'),cell=()=>E(tr,'td'),change=(k,v)=>{x[k]=v;touch()};
    fs('mix.'+i+'.kind',cell(),'סוג',isRenewalMode(model.mode)?kind:Object.fromEntries(Object.entries(kind).filter(([k])=>k!=='owner')),x.kind,v=>{change('kind',v);if(model.consideration)model.consideration.units=[];render()});
    fi('mix.'+i+'.label',cell(),'תיאור',x.label,v=>change('label',v));
    for(const [k,label] of [['count','כמות'],['area','שטח פנימי'],['outside','שטח חוץ']]){
      const c=cell();fi('mix.'+i+'.'+k,c,model.mode==='strengthen'&&x.kind==='owner'&&k==='area'?'שטח פנימי אחרי הרחבה':label,x[k],v=>change(k,v),true,k==='count');
      if(model.mode==='strengthen'&&x.kind==='owner'&&k==='area')fi('mix.'+i+'.existingArea',c,'שטח פנימי קיים שנשמר',x.existingArea,v=>change('existingArea',v),true);
    }
    select(cell(),'סוג חוץ',{balcony:'מרפסת',roof:'מרפסת גג',garden:'גינה'},x.outsideKind||'balcony',v=>change('outsideKind',v));const own=x.kind==='owner';
    if(own){for(let j=0;j<4;j++)E(cell(),'span','לא חל')}else{
      fs('mix.'+i+'.priceMode',cell(),'בסיס מחיר',{sqm:'למ״ר',unit:'ליחידה'},x.priceMode,v=>{change('priceMode',v);showUnits()});fi('mix.'+i+'.rate',cell(),'מחיר ש״ח',x.rate,v=>change('rate',v),true);if(x.priceMode==='unit')E(cell(),'span','כלול');else fi('mix.'+i+'.outRate',cell(),'מחיר חוץ ש״ח',x.outRate,v=>change('outRate',v),true);
      fs('mix.'+i+'.tax',cell(),'מע״מ',{gross:'כולל',net:'לפני מע״מ',exempt:'פטור מאומת'},x.tax,v=>change('tax',v))
    }
    fi('mix.'+i+'.source',cell(),'מקור',x.source,v=>change('source',v));b(cell(),'הסרה',()=>{model.mix.splice(i,1);if(model.consideration)model.consideration.units=[];touch();render()});
   }}
   showUnits();track('mix.add',b(units,'הוספת קבוצת יחידות',()=>{model.mix.push({kind:'sale',label:'',count:'',area:'',outside:'',priceMode:'sqm',rate:'',outRate:'',tax:'',source:''});touch();render()}));
   for(const [label,items] of ctx.groups[model.mode]){
    const section=group(content,label,false);const t=table(section,['סעיף','כמות / בסיס לחישוב','מחיר ליח׳ / %','מקור והערות','פעולה'],'mz-edit-table mz-cost-table');
    const blank=[];
    for(const [k,name,rawBasis] of items){if(k==='exchangeVAT')continue;const x=model.costs[k]??=( {} );const fixedLevy=k==='better'&&x.calculation==='fixed',basis=fixedLevy?'manual':rawBasis;const row=E(t,'tr');E(row,'td',k==='land'?'עלות הרכישה':name);const costCell=E(row,'td');const manual=['manual','percentManual'].includes(basis);let q;
     if(k==='marketing'){
       fs('marketingRevenueBasis',costCell,'בסיס לשיווק',{gross:'מכר ברוטו',net:'מכר נטו'},model.marketingRevenueBasis||'gross',v=>{if(v)model.marketingRevenueBasis=v;else delete model.marketingRevenueBasis;touch()});
     }
     if(k==='legal'){
       const method=legalMethodControls(costCell,x,touch,()=>{render();const reopened=[...content.querySelectorAll('details')].find(d=>d.querySelector('summary')?.textContent===label);if(reopened)reopened.open=true;});
       if(method!=='fixed'){legalPercentControls(row,costCell,x,touch,track);continue}
     }
     if(fixedLevy){E(costCell,'span','סכום כולל · אין צורך בבסיס או שיעור');q={value:'1'};}
     else if(manual){q=fi('cost.'+k+'.qty',costCell,basis==='manual'?'כמות / 1 לסכום כולל':'סכום לחישוב באחוזים (₪)',x.qty,v=>{x.qty=v;if(x.defaultAssumption){delete x.defaultAssumption;delete x.autoBasis;x.source='עודכן ידנית · נדרש מקור';src.value=x.source}touch()},true);if(x.autoBasis){const tip=E(costCell,'div','','mz-auto');autoFields.push({base:x.autoBasis,tip,input:q,money:basis==='percentManual'});}}else if(k!=='marketing')E(costCell,'span',basisLabels[basis]||basis);
     const rate=fi('cost.'+k+'.rate',E(row,'td'),fixedLevy?'סכום היטל השבחה בש״ח':basis.startsWith('percent')?'שיעור %':'מחיר ש״ח',x.rate,v=>{x.rate=v;if(x.defaultAssumption){delete x.defaultAssumption;delete x.autoBasis;x.source='עודכן ידנית · נדרש מקור';}else if(!String(x.source||'').includes('עודכן ידנית'))x.source=String(x.source||'')+' · עודכן ידנית';src.value=x.source;touch()},true);
     const srcCell=E(row,'td');const src=fi('cost.'+k+'.source',srcCell,'מקור',x.source,v=>{x.source=v;touch()});if(x.defaultAssumption)E(srcCell,'p',acquisitionDefaults[k]||'ברירת מחדל זמנית','mz-help');const action=E(row,'td');fs('cost.'+k+'.payer',action,'מי משלם',{buyer:'היזם / הקונה',seller:'המוכר',unknown:'טרם אומת'},x.payer||'buyer',v=>{x.payer=v;if(x.defaultAssumption&&k!=='better'){delete x.defaultAssumption;delete x.autoBasis;x.source='עודכן ידנית · נדרש מקור';src.value=x.source}touch()});if(!['land','sale','gardenHome','roofHome','owner','commercial','demolition','rent','strength'].includes(k))b(action,'איפוס',()=>{if(manual){x.qty=fixedLevy?'1':'0';q.value=x.qty}x.rate='0';rate.value='0';delete x.defaultAssumption;delete x.autoBasis;x.source='לא חל לפי בדיקת מפיק הדוח';src.value=x.source;touch()});blank.push({x,q,rate,manual,k,src,fixedLevy})
    }
    b(section,'סימון סעיפים ריקים כלא חלים',()=>{if(!confirm('לרשום אפס בסעיפים ריקים בקבוצה זו בלבד? ודא שאכן אינם חלים. חישובי חובה יישארו בבקרה.'))return;for(const z of blank){if(['land','sale','gardenHome','roofHome','owner','commercial','demolition','rent','strength'].includes(z.k))continue;if(z.fixedLevy&&String(z.x.rate??'').trim()===''){z.x.qty='1';z.x.rate='0';z.rate.value='0'}else if(z.manual&&!z.x.autoBasis&&String(z.x.qty??'').trim()===''&&String(z.x.rate??'').trim()===''){z.x.qty='0';z.q.value='0';z.x.rate='0';z.rate.value='0'}else if(!z.manual&&String(z.x.rate??'').trim()===''){z.x.rate='0';z.rate.value='0'}else continue;delete z.x.defaultAssumption;delete z.x.autoBasis;z.x.source='לא חל לפי בדיקת מפיק הדוח';z.src.value=z.x.source}touch()})
   }
   const terms=group(content,'תמורה לרכישת העסקה · לפני ואחרי',true),tg=E(terms,'div',undefined,'mz-grid');
   const term=model.consideration??={status:'unknown',units:[]};
   E(terms,'p','התמורה הנוספת אינה כוללת קרקע או דירות תמורה שכבר הוזנו. דירה שנמסרת למוכר מפחיתה מכר, אך עלות הבנייה נותרת.','mz-help');
   fs('consideration.status',tg,'מצב התמורה',{unknown:'טרם ידועה',included:'כלולה כבר בתחשיב',additional:'תמורה נוספת'},term.status,v=>{term.status=v;touch();render()});
   if(term.status!=='unknown')fi('consideration.source',tg,'מקור ותאריך לתמורה',term.source,v=>{term.source=v;touch()});
   if(term.status==='additional'){
     if(model.financeMode==='selected_rates')fs('consideration.financeAdditional',tg,'תמורה נוספת בבסיס המימון הנבחר',{yes:'כלולה',no:'לא כלולה'},typeof term.financeAdditional==='boolean'?(term.financeAdditional?'yes':'no'):'',v=>{if(v==='')delete term.financeAdditional;else term.financeAdditional=v==='yes';touch()});
     fi('consideration.cash',tg,'תמורה נוספת במזומן ש״ח',term.cash,v=>{term.cash=v;touch()},true);
     fi('consideration.extraCosts',tg,'עלויות נלוות נוספות ש״ח',term.extraCosts,v=>{term.extraCosts=v;touch()},true);
     for(const [i,x] of model.mix.entries())if(['sale','garden','roof','commercial'].includes(x.kind)){
       const a=term.units.find(u=>+u.index===i);
       input(tg,'יחידות למוכר מתוך '+(x.label||'קבוצה '+(i+1))+' (מתוך '+x.count+')',a?.count||'',v=>{term.units=term.units.filter(u=>+u.index!==i);if(v!==''&&+v!==0)term.units.push({index:i,count:v});touch()},true,true);
     }
   }
   const finance=group(content,'מימון, ערבויות והון עצמי',true),fg=E(finance,'div',undefined,'mz-grid');
   fs('financeMode',fg,'שיטת חישוב מימון',{benchmark:'אומדן אחוזי לפי מחירון הרצליה',budget:'תקציב כולל לכל הפרויקט (סכום קבוע)',rate:'אומדן ריבית לפי אשראי ממוצע',selected_rates:'אחוז לפי סעיפי עלות שנבחרו',...(ctx.monthlyFinanceAvailable===true||model.financeMode==='monthly'?{monthly:'תזרים ומימון חודשי מפורט (אופציונלי)'}:{})},model.financeMode||'budget',v=>{model.financeMode=v;if(v==='monthly'&&!model.monthlyFinance)model.monthlyFinance={rows:[]};touch();render()});
   if(model.financeMode==='monthly'){
    monthlyFinanceControls(finance,fg,model,touch,track,()=>{for(const key of fieldRegistry.keys())if(key.startsWith('monthly.rows.')||key.startsWith('monthly.row.'))fieldRegistry.delete(key)},render,fieldRegistry.get('source.financeSource'));
   }else if(model.financeMode==='selected_rates'){
    financeCostControls(finance,model,ctx.groups[model.mode],touch,track);
    for(const [k,l] of [['financePct','מימון כאחוז מסעיפי העלות שנבחרו'],['securityBase','בסיס בטחונות מתועד ש״ח'],['securityPct','בטחונות כאחוז מהבסיס'],['guaranteePct','ערבות חוק מכר כאחוז מהמכר ברוטו']])fi('data.'+k,fg,l,model.data[k],v=>{model.data[k]=v;touch()},true);
   }else if(model.financeMode==='benchmark'){for(const [k,l] of [['financePct','מימון כאחוז מההוצאות לפני מימון'],['securityPct','בטחונות כאחוז מבנייה ישירה'],['guaranteePct','ערבות חוק מכר כאחוז מהמכר']])fi('data.'+k,fg,l,model.data[k],v=>{model.data[k]=v;touch()},true)}
   else if(model.financeMode==='rate'){for(const [k,l] of [['avgLoan','יתרת אשראי ממוצעת ש״ח'],['annualRate','ריבית שנתית %'],['bankFees','עמלות בנק ש״ח']])fi('data.'+k,fg,l,model.data[k],v=>{model.data[k]=v;touch()},true)}
   else fi('data.finance',fg,ctx.fields.finance,model.data.finance,v=>{model.data.finance=v;touch()},true,false,true);
   for(const k of (['benchmark','selected_rates','monthly'].includes(model.financeMode)?['equity']:['guarantees','equity']))fi('data.'+k,fg,ctx.fields[k]+(k==='equity'?(model.financeMode==='monthly'?' (נדרש בחודשי)':' (אם ידוע)'):''),model.data[k],v=>{model.data[k]=v;touch()},true,false,true);
   if(model.financeMode==='rate')E(finance,'p','במסלול ריבית, החישוב הוא יתרת אשראי ממוצעת כפול ריבית שנתית ומשך הפרויקט בשנים, בתוספת עמלות. ערבויות יש להזין רק אם אינן כלולות במימון.','mz-help');
   if(model.financeMode!=='monthly'){const flow=group(content,'תזרים רבעוני',false);E(flow,'p','אחוזי הוצאות והכנסות רבעוניים בנפרד, כל צד מסתכם ב 100%. ללא תזרים אין אומדן שיא אשראי.','mz-help');
   const flowTable=table(flow,['רבעון','אחוז הוצאה','אחוז הכנסה'],'mz-edit-table');function showFlow(){flowTable.replaceChildren();model.flow.forEach((q,i)=>{const r=E(flowTable,'tr');E(r,'td',String(i+1));input(E(r,'td'),'הוצאה %',q.cost,v=>{q.cost=v;touch()},true);input(E(r,'td'),'הכנסה %',q.revenue,v=>{q.revenue=v;touch()},true)})}showFlow();
   b(flow,'יצירת רבעונים לפי תקופת הפרויקט',()=>{const n=Math.ceil(+model.data.months/3);if(!(n>0&&n<=60)){status.textContent='יש להזין תקופה תקינה';return}if(model.flow.length&&!confirm('להחליף את התזרים הקיים?'))return;model.flow=Array.from({length:n},()=>({cost:'',revenue:''}));touch();showFlow()});b(flow,'ללא תזרים בשלב זה',()=>{model.flow=[];touch();showFlow()});}
   const actions=E(content,'div',undefined,'mz-card'),bar=E(actions,'div',undefined,'mz-toolbar');const results=E(actions,'div',undefined,'stack');
   let review;if(model.pricebookRevision){const label=E(actions,'label',undefined,'mz-review');review=E(label,'input');review.type='checkbox';review.checked=!!model.reviewedDefaults;E(label,'span','בדקתי את התעריפים, הכמויות, סעיפי האפס והנחות העבודה ואישרתי להפיק טיוטה');review.onchange=()=>{model.reviewedDefaults=review.checked;if(current?.save)current.save.disabled=!calculated?.ready||!review.checked;if(current?.saveShort)current.saveShort.disabled=!calculated?.ready||!review.checked;}}
   function costBreakdown(r){const section=group(results,r.ready?'פירוט ההוצאות המחושבות':'פירוט חלקי של הוצאות שניתן לחשב (לא סיכום כולל)',false);const t=table(section,['סעיף','כמות / בסיס','תעריף','עלות ש״ח','מקור']);for(const x of r.lines||[]){const tr=E(t,'tr');for(const v of [x.label,x.pct?ils(x.qty):fmt(x.qty),x.pct?pct(x.rate):ils(x.rate),ils(x.amount),(x.payer==='seller'?'משולם על ידי המוכר · '+ils(x.fullAmount)+' · ':'')+(x.source||'מקור כללי')])E(tr,'td',v)}const legal=(r.lines||[]).find(x=>x.legalFee);if(legal){const f=legal.legalFee;const details=E(section,'div',undefined,'mz-card');E(details,'h2','פירוט שכר משפטי מחושב');const g=E(details,'div',undefined,'mz-grid');for(const [label,value] of [['בסיס מכר '+(f.revenueBasis==='gross'?'כולל מע״מ':'ללא מע״מ'),ils(f.base)],['שיעור חוזי',pct(f.rate)],['שכר חוזי לפני קיזוזים',ils(f.contractFee)],['תשלומי רוכשים ישירים (קיזוז)',ils(f.buyerPayments)],['עלות מלאה לפרויקט',ils(f.projectCost)],['מקדמות ששולמו (כלולות בעלות)',ils(f.advancePaid)],['יתרה לתשלום (מידע בלבד)',ils(f.remaining)],['עלות לקונה בדוח',ils(legal.amount)]]){const c=E(g,'div',undefined,'mz-value');E(c,'span',label);E(c,'strong',value)}E(details,'p','כל הסכומים בשכר ובתשלומים ללא מע״מ בר קיזוז. יתרת התשלום אינה הוצאה נוספת.','mz-help')}}
   const calc=b(bar,'חישוב ובדיקת נתונים',async()=>{if(pending)return;pending=true;calc.disabled=true;save.disabled=true;saveShort.disabled=true;results.textContent='מחשב ובודק נתונים…';const snap=JSON.stringify(model);try{const r=await api('/api/estate/'+a.id+'/zero/calculate',{rev:a.rev,model});if(!host.isConnected||ctx?.asset.id!==a.id||JSON.stringify(model)!==snap)return;calculated=r;results.replaceChildren();if(!r.ready){preview.textContent='חסרים נתונים לחישוב תקף';requiredSummary.hidden=false;requiredSummary.replaceChildren();renderRequired(requiredSummary,r.errors,fieldRegistry,ctx,model);b(results,'השלמת נתונים נדרשים · מעבר לרשימה',()=>requiredSummary.scrollIntoView({block:'center'}));costBreakdown(r);return}
     requiredSummary.replaceChildren();requiredSummary.hidden=true;renderRequired(results,[],fieldRegistry,ctx,model);const show=r.consideration?.after||r.d;preview.textContent='רווח יזמי: '+ils(show.profit)+' · '+pct(show.onCost)+' על העלות'+(!r.consideration?.after?' (לפני תמורה נוספת)':'');const dg=E(results,'div',undefined,'mz-grid');for(const [label,v] of [['הכנסות כולל מע״מ',ils(r.d.gross)],['הכנסות נטו',ils(r.d.net)],['עלויות',ils(r.d.cost)],['רווח לפני מס',ils(r.d.profit)],['רווח על העלות',pct(r.d.onCost)],['רווח על ההכנסה',pct(r.d.margin)],['דירות יזם',fmt(r.d.saleCount)],['דירות תמורה',fmt(r.d.replacementCount)]]){const card=E(dg,'div',undefined,'mz-value');E(card,'span',label);E(card,'strong',v)}
     if(r.consideration){const c=r.consideration;E(results,'h2','תמורה ורווח יזמי · יעד פנימי 18%');const t=table(results,['תרחיש','הכנסה נטו','עלות','רווח','רווח על העלות']);for(const [label,x] of [['לפני תמורה נוספת',c.before],['אחרי תמורה',c.after]]){const tr=E(t,'tr');for(const v of [label,ils(x?.net),ils(x?.cost),ils(x?.profit),x?.onCost===undefined?'טרם ידוע':Number(x.onCost).toFixed(5)+'%'])E(tr,'td',v)}E(results,'p','תקרת מזומן נוספת לפי 18%: '+ils(c.maximumAdditionalCash),'mz-help');E(results,'p',(c.after?.feasibility||r.feasibility)?.status==='below'?'מתחת לרף הפנימי — לא עובר את המסך הכלכלי':'יש לבדוק את הרף על תרחיש התמורה והמקורות','mz-help')}
     for(const w of r.warnings)E(results,'p',w,'mz-help');const sr=table(results,['תרחיש','הכנסות נטו','עלות','רווח','רווח על העלות']);for(const s of r.sensitivity){const tr=E(sr,'tr');for(const v of [s.delta===undefined?'מכר '+s.sales+'% | עלות '+s.cost+'%':'מחיר למ״ר '+ils(s.delta),ils(s.net),ils(s.total),ils(s.profit),pct(s.onCost)])E(tr,'td',v)}
     if(model.financeMode==='monthly')monthlyFundingResults(results,r);costBreakdown(r);save.disabled=!!review&&!review.checked;saveShort.disabled=save.disabled;requestId=crypto.randomUUID();
   }catch(e){results.textContent=e.message;preview.textContent='החישוב לא הושלם'}finally{pending=false;calc.disabled=false}},true);
   const genProgress=E(actions,'div',undefined,'mz-generation-progress');genProgress.hidden=true;genProgress.setAttribute('role','status');genProgress.setAttribute('aria-live','polite');
   const saveGeneration=async preferred=>{
    if(pending||!calculated?.ready||!requestId||review&&!review.checked)return;
    pending=true;
    const unlock=lockGenerationControls(content);
    const payload={rev:a.rev,model:clone(model),request_id:requestId};
    let saved=false,driveNote='',variantNote='',savedId=null;
    generationStage(genProgress,'saving','נתוני הדוח אומתו; ממתין לאישור השמירה מהשרת.');
    try{
     const r=await api('/api/estate/'+a.id+'/zero/save',payload);
     if(!r?.id||r.id!==payload.request_id)throw Error('השרת לא החזיר מזהה דוח תואם לבקשת השמירה');
     saved=true;savedId=r.id;changed=false;hooks.dirty?.(false);
     const url='/api/estate/'+a.id+'/zero/'+r.id;
     variantNote=ctx.pdfAvailable===true?'גרסת הדוח נשמרה במטריקס; PDF נוצר לפי דרישה בקישורי התצוגה/ההורדה.':'גרסת HTML נשמרה במטריקס; ניתן להדפיס או לשמור PDF דרך הדפדפן.';
     showSaved(url,r.variants?.includes('short')===true,preferred);
     generationStage(genProgress,'saved',variantNote);
     if(allowed('zero_drive')&&ctx.driveConfigured){
      generationStage(genProgress,'drive',variantNote);
      try{const dr=await api(url+'/drive',{});driveNote=dr?.pdfSaved===true?'PDF אומת בדרייב.':'עותק HTML אומת בדרייב.'}
      catch(e){driveNote='השמירה בדרייב לא אומתה: '+e.message}
     }else if(allowed('zero_drive'))driveNote='נדרשת הרשאת דרייב לשמירת עותק.';
     status.textContent='הדוח נשמר בכרטיס הנכס. '+variantNote+' '+driveNote;
     generationStage(genProgress,'done',variantNote+' '+driveNote);
     if(!host.isConnected||ctx?.asset.id!==a.id)return;
     // The server already saved the immutable version: a history refresh failure
     // must not be reported as a failed generation or enable a second generation.
     try{const updated=await api('/api/estate/'+a.id+'/zero');if(ctx?.asset.id===a.id){ctx.history=updated.history;ctx.previous=updated.previous;render()}}
     catch(e){status.textContent+=' · רשימת הגרסאות טרם עודכנה: '+e.message}
     if(!savedViews.hidden){E(savedViews,'p',variantNote+' '+driveNote,'mz-help');savedViews.scrollIntoView({block:'center'});savedViews.focus({preventScroll:true})}
    }catch(e){
     if(saved){status.textContent='הדוח נשמר בכרטיס הנכס. '+variantNote+' · '+e.message;generationStage(genProgress,'done',status.textContent)}
     else{status.textContent='לא התקבל אישור שמירה. אפשר לנסות שוב באותה בקשה. '+e.message;generationStage(genProgress,'error',status.textContent)}
    }finally{
     pending=false;unlock();
     if(saved){requestId=null;calculated=null;save.disabled=true;saveShort.disabled=true;calc.disabled=false}
    }
   };
   const save=b(bar,'צור דוח אפס מלא',()=>saveGeneration('full'),true),saveShort=b(bar,'צור דוח אפס מקוצר',()=>saveGeneration('short'),true);
   save.disabled=true;saveShort.disabled=true;if(!allowed('zero_save')){save.hidden=true;saveShort.hidden=true}current={save,saveShort,results,review,calc};refreshAuto();resetEditor();
   E(actions,'p','טיוטת בדיקת כדאיות מקצועית בלבד, לא דוח שמאי חתום. אפשר לפתוח את הדוח ולהדפיס ל PDF. ההעלאה לדרייב תלויה בהרשאה ייעודית.','mz-help')
 }
 assetSel.onchange=()=>{if(fixedAsset){assetSel.value=fixedAsset;return}if(pending){assetSel.value=ctx?.asset.id||'';return}if(changed&&!confirm('הנתונים לא נשמרו. לעבור לנכס אחר?')){assetSel.value=ctx?.asset.id||'';return}load(assetSel.value)};
 try{assets=await api('/api/zero/assets');if(!host.isConnected)return;drawAssets(selected);if(fixedAsset&&selected!==fixedAsset){status.textContent='לא ניתן לפתוח דוחות ללא נכס תואם';return}if(assets.some(x=>x.id===selected)){assetSel.value=selected;await load(selected)}else status.textContent=fixedAsset?'הנכס אינו זמין בהרשאה זו':'בחר נכס מהרשימה'}catch(e){status.textContent=e.message}
}
