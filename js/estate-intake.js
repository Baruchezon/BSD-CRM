(function(root){
'use strict';
const origins={agent:'מתווך',owner:'בעל הנכס',lawyer:'עורך דין',both:'מתווך ועורך דין',developer:'יזם',representative:'נציגות דיירים',organizer:'מארגן',internal:'מחקר פנימי',client:'לקוח',friend:'מכר',web:'פרסום',other:'אחר'};
const methods={evacuation:'פינוי בינוי',buildFirst:'בינוי פינוי',rebuild:'הריסה ובנייה מחדש',strengthen:'חיזוק ועיבוי',other:'התחדשות עירונית בבדיקה'};
const kinds={renewal:'התחדשות עירונית / פינוי בינוי',full:'מכירה',combo:'קומבינציה',part:'מכירה חלקית',partner:'שותפות',rights:'מכירת זכויות',option:'אופציה',lease:'שכירות',longLease:'חכירה',shares:'מניות',swap:'החלפה',study:'בדיקה בלבד',other:'אחר'};
const questions={people:'כמה דיירים קיימים',old:'כמה דירות קיימות',evacuate:'כמה בניינים מפנים',buildings:'כמה בניינים בונים',total:'כמה דירות בונים בסך הכול',returns:'כמה דירות תמורה',main:'שטח עיקרי מוצע במ״ר',service:'שטח שירות מוצע במ״ר'};
const clean=v=>String(v??'').trim();
const sameAddress=(a,b)=>['street','city','house'].every(k=>clean(a[k]).replace(/\s+/g,'')===clean(b[k]).replace(/\s+/g,''));
function build(p,v,agents,today){
 const old=p.intake||{},i={};
 for(const k of Object.keys(questions)){
  i[k]=clean(v[k]);
  if(i[k]&&!(/^(?:\d{1,7})$/.test(i[k])||['main','service'].includes(k)&&/^\d{1,8}\.\d{1,2}$/.test(i[k])))throw Error('יש לבדוק את הכמות בשדה '+questions[k]);
 }
 const data={...p,type:'renewal',subtype:v.method==='buildFirst'?'evacuation':v.method,market:'IL',currency:p.currency||'ILS',refDate:p.refDate||today,deal:v.deal,offered:!!p.offered};
 if(!Object.hasOwn(origins,v.origin)||!Object.hasOwn(methods,v.method)||!Object.hasOwn(kinds,v.deal)||v.deal==='renewal')throw Error('בחרו מסלול, מקור ומתווה עסקה');
 for(const k of ['planStage','permitStage','buildStage','formStage','occupancy'])data[k]||='unknown';
 for(const k of ['city','street','house','terms','price'])data[k]=clean(v[k]);
 for(const k of ['city','street','house'])if(!data[k])throw Error('דרושים עיר, רחוב ומספר בית');
 for(const k of ['block','parcel']){
  i[k]=clean(v[k]);if(i[k]&&!/^[1-9]\d{0,7}$/.test(i[k]))throw Error('בדקו את מספרי הגוש והחלקה');
  data[k]=i[k]||(!old[k]?p[k]||'':'');
 }
 if(p.type&&(!sameAddress(p,data)||['block','parcel'].some(k=>p[k]&&String(p[k])!==data[k])))throw Error('אין לשייך את החקר והמסמכים לחלקה אחרת. פתחו כרטיס נפרד או ערכו את הזיהוי בפרטים המלאים.');
 if(data.price&&(!Number.isFinite(+data.price)||+data.price<0))throw Error('בדקו את המחיר');
 if(data.deal!=='study'&&!data.terms)throw Error('פרטו את מתווה העסקה או בחרו בבדיקה בלבד');
 if(data.offered&&(data.deal==='study'||!(+(data.deal==='lease'?data.rent:data.price)>0)))throw Error('יש לעדכן את מצב ההצעה בפרטים המלאים לפני שינוי המחיר');
 const agent=agents.find(a=>a.id===v.agentId),linked=['agent','both'].includes(v.origin)&&agent;
 i.method=v.method;i.origin=v.origin;i.existing=clean(v.existing);i.work=clean(v.work);
 i.contact=clean(v.contact)||linked?.title||'';i.phone=clean(v.phone)||linked?.payload?.phone||'';
 if(!i.contact&&v.origin!=='internal')throw Error('הזינו את שם מביא העסקה או בחרו מתווך מהרשימה');
 data.origin=linked?'agent':['agent','both','lawyer','representative','organizer'].includes(v.origin)?'other':v.origin;
 data.agentId=linked?agent.id:'';
 if(data.origin==='owner'){data.ownerName=i.contact;data.ownerPhone=i.phone}
 data.unidentified=!clean(data.ownerName);
 data.referrer=['owner','agent','internal'].includes(data.origin)?'':i.contact;
 data.refPhone=data.referrer?i.phone:'';
 data.intake=i;
 if(data.subtype==='other'&&!data.detailType)data.detailType=methods.other;
 if(data.renewal&&Object.keys(i).some(k=>clean(old[k])!==clean(i[k])))data.renewal={...data.renewal,checked:false};
 return data
}
function el(p,tag,text,cls=''){const e=document.createElement(tag);e.textContent=text||'';e.className=cls;p.append(e);return e}
function bind({frame,rows,today,open,save,standard,back,record,initial}){
 const p=record?.payload||{},i=p.intake||{},agents=rows('agent').filter(a=>a.payload.available||a.id===p.agentId);
 frame(record?'עריכת נתוני הקליטה':'קליטת נכס','<form class="card mx-form" dir="rtl" id="mxIntake"></form>');
 const form=document.getElementById('mxIntake');
 function field(node,k,title,value='',kind='text',choices=null,required=false){
  const l=el(node,'label',title+(required?' *':'')),x=el(l,choices?'select':kind==='area'?'textarea':'input');
  x.name=k;x.required=required;
  if(choices){el(x,'option','בחירה').value='';for(const [v,t] of Object.entries(choices))el(x,'option',t).value=v}
  else if(kind==='area'){x.maxLength=2400;x.rows=2}
  else{x.type=kind;x.maxLength=150;if(kind==='number'){x.min=0;x.step=['price','main','service'].includes(k)?'0.01':'1';x.inputMode=x.step==='1'?'numeric':'decimal'}}
  x.value=value??'';return x;
 }
 const nature=field(form,'nature','מהות העסקה',record||initial?'renewal':'','text',kinds,true);nature.disabled=!!record;
 const wrap=el(form,'div'),generic=el(form,'button','המשך לפרטי הנכס','primary');generic.type='button';generic.onclick=()=>standard(nature.value);
 function show(){wrap.hidden=nature.value!=='renewal';generic.hidden=!nature.value||!wrap.hidden;for(const x of wrap.querySelectorAll('input,textarea,select'))x.disabled=wrap.hidden}
 nature.onchange=show;
 const grid=(title)=>{if(title)el(wrap,'h3',title);return el(wrap,'div','','mx-fields')};
 let g=grid('פרטי הנכס');
 field(g,'method','מסלול לבדיקה',i.method||p.subtype||'evacuation','text',methods,true);
 field(g,'city','עיר',p.city,'text',null,true);field(g,'street','רחוב',p.street,'text',null,true);field(g,'house','מספר בית',p.house,'text',null,true);
 field(g,'block','גוש אם נמסר',i.block??(record?.authority?'':p.block));field(g,'parcel','חלקה אם נמסרה',i.parcel??(record?.authority?'':p.parcel));
 g=grid('מקור העסקה');
 const origin=field(g,'origin','מי הביא את העסקה',i.origin||p.origin,'text',origins,true);
 const agent=field(g,'agentId','מתווך במערכת',p.agentId,'text',Object.fromEntries(agents.map(a=>[a.id,a.title])));
 const contact=field(g,'contact','שם מביא העסקה',i.contact??(p.origin==='owner'?p.ownerName:p.referrer));
 const phone=field(g,'phone','טלפון',i.phone??(p.origin==='owner'?p.ownerPhone:p.refPhone),'tel');
 const sync=()=>{agent.parentElement.hidden=!['agent','both'].includes(origin.value);contact.required=origin.value!=='internal'&&(agent.parentElement.hidden||!agent.value)};
 origin.onchange=()=>{if(!['agent','both'].includes(origin.value))agent.value='';sync()};
 agent.onchange=()=>{const a=agents.find(a=>a.id===agent.value);if(a){contact.value=a.title;phone.value=a.payload.phone||''}sync()};sync();
 g=grid('מחיר ותנאים');
 const deal=field(g,'deal','מתווה מסחרי',p.deal||'study','text',Object.fromEntries(Object.entries(kinds).filter(([k])=>k!=='renewal')),true);
 field(g,'price','מחיר מבוקש בש״ח',p.price,'number');
 const terms=field(wrap,'terms','דרישות מיוחדות ומתווה העסקה',p.terms,'area');
 deal.onchange=()=>{terms.required=deal.value!=='study'};deal.onchange();
 g=grid('מצב קיים ועבודות נדרשות');field(g,'existing','מה קיים היום',i.existing,'area');field(g,'work','מה צריך לפנות, להרוס או לבנות',i.work,'area');
 el(wrap,'h3','מידע שהתקבל על ההתחדשות');
 el(wrap,'p','ממלאים רק מה שנמסר. נתון שטרם ידוע משאירים ריק. החקר יופעל מתוך נתוני העסקה.','mx-sub');
 g=grid();for(const [k,label] of Object.entries(questions))field(g,k,label,i[k],'number');
 const note=el(wrap,'div','','mx-alert');note.setAttribute('role','status');
 const bar=el(wrap,'div','','er'),submit=el(bar,'button',record?'שמירת שינויים':'פתיחת כרטיס נכס','primary');submit.type='submit';
 const cancel=el(bar,'button','חזרה','btn');cancel.type='button';cancel.onclick=back;show();
 form.onsubmit=async e=>{
  e.preventDefault();if(submit.disabled)return;
  if(nature.value!=='renewal'){if(nature.value)standard(nature.value);return}
  try{
   const d=build(p,Object.fromEntries(new FormData(form)),agents,today());
   if(!record&&rows('asset').some(a=>a.payload.market==='IL'&&sameAddress(a.payload,d)&&a.payload.type==='renewal'))throw Error('קיים כרטיס התחדשות בכתובת. פתחו אותו מרשימת הנכסים כדי למנוע כפילות.');
   const title=d.street+' '+d.house+', '+d.city;
   if(title.length>200)throw Error('יש לקצר את הכתובת');
   if(new Blob([JSON.stringify(d)]).size>490000)throw Error('הכרטיס חורג מגודל השמירה המותר');
   submit.disabled=true;note.textContent='שומר את פרטי הקליטה…';
   const saved=await save('asset',record?.title||title,d,null,record?.id);
   saved.authority=record?.authority;open(saved.id)
  }catch(err){note.textContent=/[א-ת]/.test(err.message)?err.message:'שמירת הכרטיס לא אומתה. בדקו הרשאות ושינויים מקבילים.';submit.disabled=false}
 }
}
const api={bind,build,methods,origins,questions,kinds};
if(typeof module!=='undefined')module.exports=api;else root.EstateIntake=api;
})(globalThis);
