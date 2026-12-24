(()=>{
'use strict';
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

function bind(ctx){
 const {tools:{el,button,link,group,file,fmt},s,box,edit,asset,save,onOpen,onEvidence,sales}=ctx;
 const p=asset.payload;
 const num=x=>Number(x).toLocaleString('he-IL',{maximumFractionDigits:0}),pct=x=>x.toFixed(2)+'%';
 const refs=el(box,'div','','az-row');
 link(refs,'מידע נדל״ן ברשות המסים',sales);
 if(p.type!=='renewal'&&edit&&s.study&&/^[\w-]+$/.test(s.study))link(refs,'פתיחת דוח האפס הראשוני',file(s.study));
 if(s.appraisal&&/^[\w-]+$/.test(s.appraisal))link(refs,'דוח השמאי המקורי',file(s.appraisal));
 if(s.marketUrl?.startsWith('https://www.market2.co.il/'))link(refs,'מקור מחירי הרחוב · מרקט 2',s.marketUrl);
 if(edit)button(refs,'הוספת עסקה להשוואה',onEvidence);
 function table(parent,heads,rows){
  const shell=el(parent,'div','','az-scroll'),table=el(shell,'table'),tr=el(el(table,'thead'),'tr');
  for(const h of heads)el(tr,'th',h);
  const body=el(table,'tbody');for(const row of rows){const r=el(body,'tr');for(const v of row)el(r,'td',v)}
  return body
 }
 if(s.financeNotice)el(box,'p',s.financeNotice,'az-warn');
 const examples=s.samples||s.marketSamples||[];
 if(examples.length){
  const rates=examples.map(r=>r[5]).sort((a,b)=>a-b);
  const median=(rates[Math.floor((rates.length-1)/2)]+rates[Math.floor(rates.length/2)])/2;
  const view=group(box,examples.length+' עסקאות בסביבה · חציון '+num(median)+' ₪ למ״ר'+(s.samples?' אקוויוולנטי':' מדווח'));
  el(view,'p',s.samples?'מדוח השמאי, עמודי קובץ 38 עד 41. מחירים לפי שטח משוקלל בדוח, כולל דירות מיוחדות. מחירי היצע הושמטו.':'נתוני מרקט 2 כפי שהוצגו במיליונים מעוגלים. העסקאות ברחוב, בחלקות אחרות. המחיר למ״ר מחושב מהשטח המדווח.');
  table(view,['כתובת','מועד','מ״ר',s.samples?'חוץ':'חדרים','מחיר ₪','₪ למ״ר',s.samples?'עמוד':'זיהוי'],examples.map(x=>x.map((v,i)=>i===4||i===5?num(v):v)));
  el(view,'p','הנתונים טרם אומתו ישירות מול רשות המסים. נדרשות התאמות לזמן, מצב, שטח, קומה וחניה. אין להסיק את שווי הנכס מהחציון הזה.');
 }
 const salesRows=(ctx.facts||[]).map(x=>x.payload).filter(v=>v.metric==='comparable'&&v.saleCurrency===p.currency&&v.comparableConfirmed&&+v.saleArea>0&&+v.salePrice>0&&v.saleDate<=ctx.today()&&window.EstateCore.grade(v)==='verified');
 const verified=[...new Map(salesRows.map(v=>[v.saleId,v])).values()];
 const rates=verified.map(v=>v.salePrice/v.saleArea).sort((a,b)=>a-b);
 if(verified.length>=3&&+p.size>0){
  const mid=(rates[Math.floor((rates.length-1)/2)]+rates[Math.floor(rates.length/2)])/2;
  el(box,'p','אומדן השוואתי ראשוני לפי '+verified.length+' עסקאות שאושרו בכרטיס · '+num(mid)+' למ״ר כפול '+p.size+' מ״ר · '+num(mid*p.size)+' '+p.currency+' לפני התאמות');
 }else el(box,'p','לחישוב שווי השוואתי נדרשים שטח מתאים ושלוש עסקאות סגורות שאושרו בכרטיס. כרגע אושרו '+verified.length+'.');
 if(p.currency!=='ILS'){el(box,'p','תחשיב דוח אפס זמין בכרטיס שקלי');return}
 if(p.type==='renewal'){
  if(!window.EstateRenewal||!window.EstateRenewalView){el(box,'p','טבלת ההתחדשות לא נטענה. יש לרענן את הכרטיס.','az-warn');return}
  window.EstateRenewalView.bind(ctx);return
 }
 const empty={source:'',vat:'',units:[],costs:['קרקע, מיסים ודיירים','בנייה ישירה','תכנון ואגרות','ניהול ופיקוח','שיווק ומשפטיות','בלתי צפוי'].map(x=>[x,'']),finance:'',mode:'budget',loan:'',rate:'',months:'',fees:'',equity:''};
 let m=structuredClone(p.feasibility||s.baseline||empty);
 const panel=el(box,'div');
 const title=el(panel,'h3','דוח אפס · תחזית לפרויקט בשקלים');
 el(panel,'p',p.feasibility?'תרחיש שמור בכרטיס':s.baseline?s.study?'תרחיש לדוגמה בלבד. לא אומת מחיר רכישה. שינוי הנחות מחייב עדכון עלויות ומימון.':'נתוני בסיס מדוח השמאי. שינוי ערכים יוצר תרחיש עבודה נפרד.':'מלאו את ההנחות כדי לחשב תחזית. הזינו אפס רק לסעיף שבדקתם.');
 const results=el(panel,'div');
 function input(parent,label,v,set,numeric=false){
  const x=el(parent,'input');x.type=numeric?'number':'text';if(numeric){x.step='any';x.min='0'}
  x.setAttribute('aria-label',label);x.value=v??'';x.disabled=!edit;
  x.oninput=()=>{set(x.value);draw()};return x
 }
 function fields(parent,defs){
  const row=el(parent,'div','','az-grid');
  for(const [key,label] of defs)input(el(row,'label',label),label,m[key],v=>m[key]=v,key!=='source');
 }
 fields(panel,[['source','מקור, מועד והנחות'],['vat','מע״מ על מכירה באחוזים'],['equity','הון עצמי ₪'],['months','משך בחודשים']]);
 function editable(key,header,title,addLabel,blank){
  const g=group(panel,title),body=table(g,header.concat('פעולה'),[]);
  function render(){
   body.replaceChildren();
   m[key].forEach((row,i)=>{
    const tr=el(body,'tr');
    header.forEach((h,k)=>input(el(tr,'td'),h+' '+(i+1),row[k],v=>row[k]=v,key==='units'?k===3||k===5:k===1));
    if(edit)button(el(tr,'td'),'הסרה',()=>{m[key].splice(i,1);render();draw()})
   })
  }
  if(edit)button(g,addLabel,()=>{m[key].push(blank());render();draw();body.lastChild.querySelector('input').focus()});
  render();g.open=!m[key].length;return g;
 }
 editable('units',['דירה','קומה','חדרים','שטח מ״ר','חוץ מ״ר','מחיר כולל מע״מ'],'דירות היזם ומחירי מכירה','הוספת דירה',()=>['','','','','','']);
 editable('costs',['סעיף','עלות ללא מע״מ'],'קרקע, בנייה והוצאות ללא מימון','הוספת סעיף',()=>['','']);
 const funding=group(panel,'מימון, ריבית וערבויות');
 const tab=el(funding,'select');tab.setAttribute('aria-label','שיטת מימון');
 for(const [key,text] of [['budget','תקציב מימון כולל'],['rate','ריבית פשוטה על אשראי ממוצע']])el(tab,'option',text).value=key;
 tab.value=m.mode;tab.disabled=!edit;
 const budget=el(funding,'div'),bank=el(funding,'div');
 fields(budget,[['finance','מימון, ערבויות ועמלות ₪']]);
 fields(bank,[['loan','אשראי מנוצל ממוצע ₪'],['rate','ריבית שנתית באחוזים'],['fees','עמלות וערבויות ₪']]);
 el(bank,'p','הריבית מחושבת על יתרה ממוצעת לאורך תקופת הפרויקט. יש להזין נתוני הצעה מהבנק. חישוב זה מחליף את תקציב המימון.');
 const out=el(panel,'div'),feedback=el(panel,'p');feedback.role='status';
 const tools=el(panel,'div','','az-row');
 let keep;
 if(edit)keep=button(tools,'שמירת תרחיש בכרטיס',async()=>{
  if(!evaluate(m))return;keep.disabled=true;
  try{const r=await save('asset',asset.title,{...p,feasibility:structuredClone(m)},null,asset.id);r.authority=asset.authority;onOpen(r.id)}
  catch{feedback.textContent='התרחיש לא נשמר. בדקו הרשאות או שינוי מקביל בכרטיס.';keep.disabled=false}
 },true);
 if(edit&&s.baseline&&p.feasibility)button(tools,'שחזור בסיס מהדוח',()=>{panel.remove();box.replaceChildren(box.querySelector('summary'));bind({...ctx,asset:{...asset,payload:{...p,feasibility:null}}})});
 el(panel,'p','להפקת PDF מהנתונים השמורים בחרו בדוח אפס ברשימת הדוחות. זו טיוטה עסקית לבדיקת שמאי.');
 function draw(){
  const r=evaluate(m);feedback.textContent='';results.replaceChildren();out.replaceChildren();if(keep)keep.disabled=!r;
  if(!r){el(results,'p','להשלמה נדרשים מקור, מע״מ, מזהה ייחודי לכל דירה, שטח, מחיר, כל סעיפי העלות ונתוני מימון.','az-warn');return}
  const cards=el(results,'div','','az-grid');
  for(const [label,val] of [['מכירות כולל מע״מ',num(r.gross)],['הכנסות ללא מע״מ',num(r.net)],['עלות כוללת',num(r.cost)],['מתוכה מימון',num(r.finance)],['רווח לפני מס',num(r.profit)],['רווח לעלות',pct(r.onCost)],['רווח למחזור',pct(r.margin)],['דירות למכירה',m.units.length]]){
   const v=el(cards,'div',label);el(v,'strong',val)
  }
  el(out,'h3','רגישות לשינוי בהכנסות ובעלויות');
  table(out,['תרחיש','הכנסה','עלות','רווח','רווח לעלות'],r.sensitivity.map(([a,b,c,d],i)=>[['בסיס','עלויות עולות ב 10%','הכנסות יורדות ב 10%','שני השינויים יחד'][i],num(a),num(b),num(c),pct(d)]));
  el(out,'p','שטח דירות למכירה '+fmt(r.area)+' מ״ר · מחיר איזון ממוצע כולל מע״מ '+num(r.breakEven)+' ₪ למ״ר פנימי. ללא שקלול שטחי חוץ.');
  if(s.audit)el(out,'p',s.audit,'az-warn');
 }
 tab.onchange=()=>{m.mode=tab.value;budget.hidden=m.mode!=='budget';bank.hidden=m.mode!=='rate';draw()};tab.onchange();
}
window.EstateZero={bind,evaluate};
})();