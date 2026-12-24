(()=>{
'use strict';
const R=window.EstateRenewal;
function bind(ctx){
 const {box,asset,edit,save,onOpen,tools:{el,button,group,fmt},s}=ctx,p=asset.payload;
 const defaults=window.EstateFindings?.prefill(p,s,ctx.facts)||{};
 const m=structuredClone(p.renewal||{mix:[],rates:{},plan:p.planRef||'',file:p.buildingFile||'',...defaults});
 if(m.mode!==p.subtype)m.checked=false;
 m.mode=p.subtype;
 const form=el(box,'form','','rn-form');form.onsubmit=e=>e.preventDefault();
 const simple=x=>Number.isFinite(x)?fmt(x):'טרם חושב';
 const money=x=>Number.isFinite(x)?fmt(Math.round(x))+' ₪':'טרם חושב';
 const top=el(form,'div','','az-grid'),values={};
 for(const [k,t] of Object.entries({total:'סך דירות מתוכנן',returns:'דירות תמורה או שימור',developer:'דירות יזם למכירה'})){
  const a=el(top,'div',t);values[k]=el(a,'strong');
 }
 el(form,'p','הכנסה ממכירת דירות יזם בלבד. בפינוי בינוי עלות הבנייה כוללת גם את דירות התמורה. בחיזוק מחושבות הרחבות ושיקום המבנה הקיים.');
 if(!p.renewal&&Object.keys(defaults).length)el(form,'p','הצעה למילוי לפי נתוני ההשוואה בכרטיס. מספרים שנמסרו מוצגים כמידע שהתקבל. יש לבדוק כל נתון לפני אישור.','az-warn');
 el(form,'p','אפשר לשמור טבלה חלקית. אפס מציין סעיף שנבדק ואינו חל. השאירו נתון חסר ריק. השטחים במ״ר והסכומים בשקלים.','az-caption');
 const pending=el(form,'p','','az-warn');
 const input=(node,obj,k,title,kind='number')=>{
  const l=el(node,'label',title),v=el(l,'input');v.type=kind;v.disabled=!edit;
  if(kind==='number'){v.min='0';v.step=R.counts.includes(k)||k==='count'?'1':'any';v.inputMode=v.step==='1'?'numeric':'decimal'}
  else if(kind==='date')v.max=ctx.today();
  else v.maxLength=500;
  v.value=obj[k]??'';v.dataset.field=k;
  v.oninput=()=>{obj[k]=v.value};
  return v
 };
 const sections=[];
 for(const [i,[title,fields]] of R.fields.entries()){
  const panel=group(form,(i+1)+' · '+title);sections.push(panel);
  if(!i){
   panel.open=!m.checked;
   el(panel,'p',ctx.identifiers||'נדרשים גוש וחלקה בכרטיס הנכס','az-warn');
   el(panel,'p','הזינו תקרות לפי מסמך תקף. אל תעתיקו תרחיש צפיפות או שטח חלקה כזכות בנייה. הזינו מרפסות בנפרד ללא כפל בשטח העיקרי.');
  }
  if(i===1)el(panel,'p','מספר הדירות הקיימות משמש להשוואה. מספר משקי הבית נדרש לתחשיב הפינוי. בהחזר שאינו דירה לכל דירה יש לפרט את ההסדר בסעיף התקבולים.');
  if(i===3)el(panel,'p','הזינו תקבולים נפרדים בלבד. אין לכלול חניה שכבר תומחרה בדירה. בסיסי המס ושיעוריהם לפי בדיקה פרטנית.');
  const grid=el(panel,'div','','rn-grid');
  for(const [k,label] of Object.entries(fields))input(grid,m,k,label,k==='date'?'date':R.strings.includes(k)?'text':'number');
 }
 const mix=group(form,'5 · תמהיל דירות, הרחבה ומחירי מכר');
 el(mix,'p','שורה לכל טיפוס. בדירת תמורה מוסיפים הרחבה לשטח הקיים. שטח שירות פנימי כגון ממ״ד הוא חלק מהשטח הסופי. הזינו מחירי מכר כולל מע״מ. מחיר החוץ חל על מרפסות וגינה יחד.');
 const cards=el(mix,'div');
 function renderMix(){
  cards.replaceChildren();
  for(const [i,x] of m.mix.entries()){
   const card=el(cards,'article'),head=el(card,'div','','az-row');
   el(head,'strong',(i+1)+' · '+R.types[x.type]);
   if(edit)button(head,'הסרת שורה',()=>{if(Object.keys(x).length>1&&!confirm('להסיר את שורת התמהיל?'))return;m.mix.splice(i,1);renderMix();changed()});
   const grid=el(card,'div','','rn-grid'),o=x.type==='owner';
   input(grid,x,'label','טיפוס, קומה וחדרים','text');input(grid,x,'count','מספר דירות');
   input(grid,x,'area',o?'שטח קיים לדירה':'שטח פנימי לדירה');
   if(o)input(grid,x,'extra','הרחבה לדירה');
   input(grid,x,'service','מתוכו שירות לדירה בסיום');
   input(grid,x,'balcony','מרפסת לדירה');input(grid,x,'roof','מרפסת גג לדירה');input(grid,x,'garden','גינה לדירה');
   if(!o){input(grid,x,'price','מחיר למ״ר פנימי');input(grid,x,'outPrice','מחיר למ״ר חוץ')}
   el(card,'strong','','rn-subtotal');
  }
 }
 renderMix();
 if(edit){
  const add=el(mix,'div','','az-row');
  for(const [type,t] of Object.entries(R.types))button(add,'הוספת '+t,()=>{if(m.mix.length>=150)return;m.mix.push({type});renderMix();changed();cards.lastChild.querySelector('input').focus()});
 }
 const area=el(form,'div','','az-caption');
 const expenses=group(form,'6 · הוצאות בנייה, פינוי, יועצים ומימון');
 el(expenses,'p','המחירים ללא מע״מ. לכל סעיף מוצגים בסיס החיוב, כמות, תעריף וסכום. הזינו אחוזים כמספר שלם או עשרוני. למשל 0.9 עבור 0.9%.');
 el(expenses,'p','בסיס הליווי כולל בנייה ישירה והוצאות מהריסה ועד שיווק, ללא רכישה, החתמה, ערבויות ומימון. יש להזין שיעור לכל התקופה ולוודא שאין כפל ערבויות.');
 const costRows={},groups=[];
 for(const [title,entries] of R.costs){
  const g=group(expenses,title);groups.push([g,title,entries]);
  for(const [k,label,,pct] of entries){
   const row=el(g,'div','','rn-cost'),name=el(row,'div');el(name,'b',label);
   const qty=el(name,'div','','az-caption'),v=input(row,m.rates,k,pct?'שיעור באחוזים':'מחיר ליחידה'),amount=el(row,'b');
   v.setAttribute('aria-label',label+(pct?' באחוזים':' בשקלים'));costRows[k]={qty,v,amount};
  }
 }
 const summary=el(form,'section');el(summary,'h3','בדיקת כדאיות');
 const metrics=el(summary,'div','','az-grid'),issues=group(summary,'נתונים להשלמה'),gaps=el(issues,'div');
 const levels=group(summary,'רגישות לרווח לפי שינוי מחיר מ״ר פנימי'),comparison=el(levels,'div');
 el(levels,'p','מחירי חוץ, חניות ותוספות נשארים קבועים. שיווק, ערבויות ומימון מחושבים מחדש.');
 const confirmLine=el(form,'label','','az-row'),check=el(confirmLine,'input');check.type='checkbox';check.disabled=!edit;check.checked=!!m.checked;
 el(confirmLine,'span','בדקתי את הזכויות, תיק הבניין, התמורות, מחירי המכר והעלויות מול המקורות שרשמתי. זהו תחשיב פנימי בלבד.');
 const note=el(form,'p','','az-warn');note.setAttribute('role','status');
 const actions=el(form,'div','','az-row');
 const buttons=[];
 if(edit)for(const row of [actions,el(form,'div','','az-row')]){
  if(row!==actions)form.insertBefore(row,pending);
  const b=button(row,'שמירת טבלת התחדשות בכרטיס',async()=>{
   if(buttons.some(x=>x.disabled))return;
   buttons.forEach(x=>x.disabled=true);
   const snapshot=structuredClone(m);
   try{
    if(asset.rev!==ctx.currentRev?.()&&ctx.currentRev)throw Error();
    const r=await save('asset',asset.title,{...p,renewal:snapshot},null,asset.id);
    r.authority=asset.authority;
    if(JSON.stringify(snapshot)!==JSON.stringify(m)){asset.rev=r.rev;changed();note.textContent='נשמרה גרסה קודמת. יש לשמור שוב את השינויים האחרונים.';return}
    onOpen(r.id);
    const fresh=document.querySelector('#estateAuthority .rn-form');if(fresh){fresh.closest('details').open=true;fresh.querySelector('.rn-message').textContent='הטבלה נשמרה בכרטיס. לא הופק דוח.';fresh.scrollIntoView({block:'start'})}
   }catch{pending.textContent=note.textContent='שמירת הנתונים לא אומתה. ייתכן שהכרטיס השתנה. השינויים נשארו בטופס.'}
   finally{buttons.forEach(x=>x.disabled=false)}
  },true);buttons.push(b)
 }
 const message=el(form,'p','','rn-message');form.prepend(message);
 function changed(e){
  if(e?.target===check)m.checked=check.checked;else check.checked=m.checked=false;
  form.dataset.dirty='yes';ctx.markChanged?.();message.textContent='שינויים טרם נשמרו';
  ctx.root.querySelector('#estateFiles')?.dispatchEvent(new Event('renewalChange'));
  paint();
 }
 form.addEventListener('input',changed);
 function paint(){
  const model={...p,renewal:m},{d,lines,mix:rows,errors,sources,ready}=R.calculate(model);
  for(const [k,v] of Object.entries(values))v.textContent=d[k]>=0&&Number.isInteger(d[k])?fmt(d[k]):'חסר';
  const labels=[...new Set([...sources,...errors])];
  pending.textContent=ready?'הנתונים הושלמו לפי אישור בכרטיס. הזכויות כפופות למסמכים.':'ממתין להשלמה · '+labels.slice(0,3).join(' · ')+(labels.length>3?' · ועוד '+(labels.length-3):'');
  gaps.replaceChildren();for(const x of labels)el(gaps,'div',x);issues.hidden=ready;
  const complete=rows.length===m.mix.length&&rows.length>0;
  cards.querySelectorAll('.rn-subtotal').forEach((v,i)=>{const r=rows[i];v.textContent=complete?'שטח פנימי כולל '+fmt(r.inside*r.n)+' מ״ר · תקבולים '+money(r.gross):'יש להשלים את שורות התמהיל'});
  area.textContent=complete?'מתוכנן מול מותר במ״ר · '+[['עיקרי','mainUsed','main'],['שירות','serviceUsed','service'],['מרתף','basement','below'],['מרפסות','balconies','outLimit']].map(([t,a,b])=>t+' '+simple(d[a])+' מתוך '+simple(d[b])).join(' · '):'ממתין לתמהיל הדירות';
  const totals={};
  for(const r of lines){
   const {qty,v,amount}=costRows[r.key],wait=!complete&&['saleArea','ownerBuild','gardenArea','balcony','roofArea','balconies','gross','direct','finBase'].includes(r.basis);
   qty.textContent=r.unit+' · '+(wait?'ממתין לתמהיל':simple(r.qty));v.disabled=!edit||r.qty===0&&!wait;
   amount.textContent=wait?'ממתין':money(r.amount);
   totals[r.group]=(totals[r.group]??0)+(wait?NaN:r.amount);
  }
  for(const [g,t] of groups)g.querySelector('summary').textContent=t+' · '+money(totals[t]);
  metrics.replaceChildren();levels.hidden=!!errors.length;comparison.replaceChildren();
  if(errors.length){note.textContent='חסרים נתונים לתחשיב. אפשר לשמור טיוטה.';return}
  note.textContent=ready?'ניתן לשמור ולהפיק בנפרד לפי בחירה.':'תרחיש בלבד. הפקת דוח אפס מחייבת השלמת המקורות והאישור.';
  for(const [t,v] of [['מכר כולל מע״מ',d.gross],['מכר ללא מע״מ',d.net],['בנייה ישירה',d.direct],['עקיפות כולל מימון',d.indirect],['סך עלויות',d.cost],['רווח לפני מס',d.profit],['רווח על העלות',d.margin],['רווח שנתי ממוצע',d.annual]]){
   const c=el(metrics,'div',t);el(c,'strong',t==='רווח על העלות'?fmt(v)+'%':money(v))
  }
  for(const v of R.sensitivity(model))el(comparison,'p',(v.delta>0?'+':'')+fmt(v.delta)+' ₪ למ״ר · '+(v.valid||!ready&&rows.every(r=>!r.rate||r.rate+v.delta>0)?money(v.profit)+' · '+fmt(v.margin)+'%':'מחיר אינו תקין'));
 }
 paint()
}
window.EstateRenewalView={bind};
})();
