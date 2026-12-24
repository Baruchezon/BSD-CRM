(function(root){
'use strict';
const dateOf=v=>{
 if(!v)return null;
 const match=String(v).match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
 const d=new Date(match?[match[3],match[2].padStart(2,'0'),match[1].padStart(2,'0')].join('-'):v);
 return isNaN(d)||d.getFullYear()<1800?null:d;
};
function age(v,now=new Date()){
 const d=dateOf(v);if(!d)return 'ללא תאריך במקור';
 let months=(now.getFullYear()-d.getFullYear())*12+now.getMonth()-d.getMonth()-(now.getDate()<d.getDate()?1:0);
 const y=Math.floor(months/12),m=months%12;
 const text=d>now?'תאריך עתידי':!months?'פחות מחודש':[y===1?'שנה':y===2?'שנתיים':y>0?y+' שנים':'',m===1?'חודש':m===2?'חודשיים':m>0?m+' חודשים':''].filter(Boolean).join(' ו');
 return d.toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'})+' · '+text;
}
function list({s={},geo,official,inventory=[],visuals=[],E}){
 const result=[],seen=new Set();
 function add(group,title,url,date,when,source,extra={}){
  const id=extra.visual?.id||extra.file?.id||extra.id||url;
  if(!title||!id||seen.has(id)||(!extra.visual&&!extra.file&&!extra.text&&!/^https:\/\//.test(url)))return;
  seen.add(id);result.push({id,group,title,url,date,when,source,...extra});
 }
 for(const v of visuals)add('שרטוטים',v.title,v.url,v.issued,'מסמך',v.source,{visual:v});
 for(const file of inventory){
  if(file.state==='generated'||!file.name||!/^[-\w]{10,150}$/.test(file.id))continue;
  if(![0,2].includes(file.section)&&!/תשריט|תכנית|תוכנית|שרטוט|גרמושק|מדידה|היתר בנ|תב["״]?ע|זכויות בנ|תיק בנ/.test(file.name))continue;
  const group=/הוראות|זכויות/.test(file.name)?'זכויות':/תב["״]?ע|תקנון/.test(file.name)?'תוכניות':/היתר|אכלוס|תיק בנ|טופס 4/.test(file.name)?'רישוי':file.section===2&&!/תשריט|תוכנית|תכנית/.test(file.name)?'רישוי':'שרטוטים';
  add(group,file.name,'https://drive.google.com/open?id='+file.id,file.modified,'עדכון קובץ',E.origin(file),{file});
 }
 for(const [key,title,group] of [['approvedDrawing','גיליון שטחים מאושר','שרטוטים'],['measuredPlan','מפת מדידה','שרטוטים'],['planningMap','מפת תחולה','תוכניות'],['baseRules','תקנון תוכנית בסיס','זכויות'],['zoningRules','הוראות התוכנית','זכויות'],['cityInfo','דף מידע עירוני','זכויות'],['occupancySource','מסמך אכלוס','רישוי']])if(s[key])add(group,title,s[key],null,'','מסמכי הוועדה');
 if(s.rights)add('זכויות','זכויות בנייה שנבדקו בכרטיס',s.baseRules||s.cityInfo,null,'','מקורות הכרטיס',{text:[s.rights,s.conditions,s.statusReason].filter(Boolean).join('\n'),id:'rights'});
 const city=geo?.municipal,register=geo?.crossCheck;
 const file=city?.findings?.buildingFile;
 if(file)add('רישוי','תיק בניין '+file.value,file.url,null,'',file.source);
 for(const r of official?.rows||[])for(const x of r.links||[])add(x.title.startsWith('תכנית')?'תוכניות':'רישוי',x.title,x.url,x.date,x.title.startsWith('בקשה')?'הגשה':'עדכון בוועדה','ועדה מקומית');
 for(const x of [...(city?.permits||[]),...(register?.jerusalem||[])])add('רישוי',[x.id?'היתר '+x.id:'',x.request?'בקשה '+x.request:'',x.status].filter(Boolean).join(' · '),x.url,x.date,x.id?'היתר':'עדכון סטטוס','רישוי עירוני',{id:'permit'+x.request+'/'+x.id,text:[x.kind,x.description].filter(Boolean).join('\n')});
 for(const x of [...(register?.plans||[]),...(geo?.entries||[]),...(city?.plans||[])]){
  const group=x.scope==='כלל עירונית'||/^תמ[״"]?א/.test(x.number)?'כלליות':'תוכניות';
  add(group,[x.number,x.name,x.status].filter(Boolean).join(' · '),x.url,x.updated,'עדכון במאגר',x.scope?'עירייה · תחולה לבדיקה':'מינהל התכנון · תחולה לבדיקה');
 }
 const rank={'שרטוטים':0,'רישוי':1,'זכויות':2,'תוכניות':3,'כלליות':4};
 const priority=x=>x.file?(/תוכניות|תכניות|טבלאות שטחים/.test(x.title)&&/\.pdf$/i.test(x.title)?0:/\.sgn$/i.test(x.title)?4:1):x.visual?2:5;
 return result.sort((a,b)=>priority(a)-priority(b)||rank[a.group]-rank[b.group]||(dateOf(b.date)?.getTime()||0)-(dateOf(a.date)?.getTime()||0));
}
function paint(host,ctx,ui){
 const {el,button,link}=ui;
 const entries=list(ctx);
 const state=ctx.state;
 if(state.open&&host.querySelector('.mx-view')&&entries.some(x=>x.id===state.open))return;
 host.replaceChildren();
 const show=()=>{
  state.open=null;host.replaceChildren();
  const h=el(host,'div','','mx-meta');
  const count=entries.filter(x=>x.file).length;
  el(h,'h2','שרטוטים ותוכניות · '+count+' קבצים בתיק');
  if(ctx.refresh)button(h,'רענון קבצים',async e=>{e.currentTarget.disabled=true;await ctx.refresh()});
  if(ctx.note)el(host,'small',ctx.note);
  if(ctx.edit)button(h,'הוספת שרטוט',ctx.add);
  if(!entries.length){el(host,'p',ctx.loaded?'לא נמצאו מסמכים להצגה בתיק ובחקר האחרון.':'בודק אילו מסמכים זמינים…');return}
  const bar=el(host,'div','','mx-select');
  const box=el(host,'div');
  const groups=['קבצים בתיק','הכול','שרטוטים','רישוי','זכויות','תוכניות','כלליות'].filter(g=>g==='הכול'||g==='קבצים בתיק'&&count||entries.some(x=>x.group===g));
  function filter(group){
   if(count||group!=='הכול')state.filter=group;box.replaceChildren();
   for(const b of bar.children)b.setAttribute('aria-pressed',String(b.textContent===group));
   for(const x of entries.filter(x=>group==='הכול'||group==='קבצים בתיק'&&x.file||x.group===group)){
    const b=button(box,'',()=>open(x),'mx-document');
    const label=el(b,'span');el(label,'b',x.title);el(label,'small',[x.group,x.source].filter(Boolean).join(' · '));
    el(b,'span',(x.date?x.when+' · ':'')+age(x.date));el(b,'b','לצפייה ‹');
   }
  }
  for(const g of groups)button(bar,g,()=>filter(g),'btn');
  filter(groups.includes(state.filter)?state.filter:count?'קבצים בתיק':'הכול');
 };
 function open(x){
  state.open=x.id;host.replaceChildren();
  const view=el(host,'div','','mx-view');
  button(view,'חזרה לרשימה',()=>{show();host.scrollIntoView({block:'start'})});
  el(view,'h2',x.title);el(view,'small',[x.source,(x.date?x.when+' · ':'')+age(x.date)].filter(Boolean).join(' · '));
  const tools=el(view,'div','','mx-select');
  if(x.url&&(x.text||x.file||x.visual||ctx.E.pdf(x.url)))link(tools,'פתיחה במקור',x.url);
  if(x.file?.publicOrigin&&ctx.E.pdf(x.file.publicOrigin))link(tools,'מקור ציבורי',x.file.publicOrigin);
  if(x.visual)ctx.render(view,x.visual);
  else{
   if(x.text)el(view,'p',x.text);
   if(x.file&&root.EstateSheet&&[0,2].includes(x.file.section)){
    root.EstateSheet.open(view,tools,x,ctx,ui);
   }else if(x.file||ctx.E.pdf(x.url)){
    const frame=el(view,'iframe');frame.title=x.title;frame.referrerPolicy='no-referrer';
    frame.src=x.file?'https://drive.google.com/file/d/'+x.file.id+'/preview':x.url;
   }else if(!x.text&&x.url){
    const a=link(view,'פתיחת המסמך באתר הרשות',x.url);
    a.className='primary';a.click();
   }
   if(x.group==='שרטוטים'&&ctx.edit&&!x.file)button(view,'הוספת תמונת תוכנית למדידות ולסיור',ctx.add);
  }
  view.scrollIntoView({block:'start'});
 }
 show();
}
const api={age,list,paint};
if(typeof module!=='undefined')module.exports=api;else root.EstatePlanList=api;
})(globalThis);
