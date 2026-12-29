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
const P=typeof module!=='undefined'?require('./matrix-provenance.js'):root.MatrixProvenance;
const fileId=id=>typeof id==='string'&&/^[-\w]{10,150}$/.test(id);
const driveView=id=>fileId(id)?'https://drive.google.com/file/d/'+encodeURIComponent(id)+'/view':'';
const provenance=file=>P.detail(file).status;
function itemLabel(x){return x.file?P.fileLabel(x.file):x.visual?P.fileLabel({...x.visual,sourceName:x.visual.source||''}):P.linkLabel(x.url,x.source,true)}
const categoryNames={drawings:'שרטוטים',planning:'תוכניות',permits:'רישוי',zoning:'תוכניות',rights:'זכויות',materials:'מסמכים נוספים',reports:'דוחות'};
function indexedGroups(file){
 const c=file?.contentClassification,i=file?.documentIndex;
 if(!c?.verified||c.documentModified!==file.modified||!i?.contentVerified||!Array.isArray(i.categories))return [];
 const groups=i.categories.map(x=>categoryNames[x]).filter(Boolean);
 if(c.type==='presentation')groups.push('מצגות');
 return [...new Set(groups)];
}
function fileGroup(file){
 const indexed=indexedGroups(file);if(indexed.length)return indexed[0];
 const n=String(file.name||'');
 if(/מצגת|presentation|\.pptx?$/i.test(n))return 'מצגות';
 if(/הוראות|זכויות/.test(n))return 'זכויות';
 if(/תב["״]?ע|תקנון/.test(n))return 'תוכניות';
 if(/היתר|אכלוס|תיק בנ|טופס 4/.test(n))return 'רישוי';
 if(/תשריט|תכניו?ת|תוכניו?ת|שרטוט|גרמושק|מדידה|טבלאות שטחים|גיליון שטחים|\.(dwg|dxf)$/i.test(n))return 'שרטוטים';
 if(file.section===0)return 'מסמכים נוספים';
 if(file.section===2)return 'רישוי';
 return '';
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
  if(!file.name||!fileId(file.id))continue;
  const group=fileGroup(file);if(!group)continue;
  add(group,file.name,driveView(P.documentFileId(file)),file.modified,'עדכון קובץ',E.origin(file),{file,groups:indexedGroups(file)});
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
 const rank={'שרטוטים':0,'רישוי':1,'זכויות':2,'תוכניות':3,'כלליות':4,'מצגות':5,'מסמכים נוספים':6};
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
  const comparisonGroups={permit:['רישוי','תוכניות'],permit_application:['רישוי','תוכניות'],statutory_plan:['תוכניות'],floor_plan:['שרטוטים','תוכניות'],area_schedule:['שרטוטים','תוכניות'],survey:['שרטוטים','תוכניות']};
  const pairs=(Array.isArray(ctx.comparisons?.pairs)?ctx.comparisons.pairs:[]).filter(pair=>[pair.left,pair.right].every(side=>ctx.inventory.some(f=>f.id===side.id&&f.modified===side.modified)));
  const groups=['קבצים בתיק','הכול','שרטוטים','מצגות','רישוי','זכויות','תוכניות','כלליות','מסמכים נוספים','דוחות'].filter(g=>g==='הכול'||g==='קבצים בתיק'&&count||entries.some(x=>x.group===g||x.groups?.includes(g)));
  function filter(group){
   if(count||group!=='הכול')state.filter=group;box.replaceChildren();
   for(const b of bar.children)b.setAttribute('aria-pressed',String(b.textContent===group));
   const relevant=pairs.filter(pair=>comparisonGroups[pair.type]?.includes(group));
   if(relevant.length){
    const compare=el(box,'section','','mx-comparison');el(compare,'h3','השוואת מסמכים מאותו סוג');
    for(const pair of relevant){
     const detail=el(compare,'details');detail.open=pair.color==='red';el(detail,'summary',(pair.color==='red'?'פערים מאומתים':pair.color==='green'?'קבצים זהים לפי SHA-256 מאומת':'אין די מידע להשוואה'),'mx-compare-'+pair.color);
     const cols=el(detail,'div','','mx-compare-sides');for(const [label,x] of [['התקבל',pair.left],['נוצר',pair.right]]){
      const side=el(cols,'div');el(side,'b',label);el(side,'p',x.name);el(side,'small',[x.source,x.sourceDate&&'תאריך מסמך '+x.sourceDate,x.modified&&'עדכון קובץ '+x.modified].filter(Boolean).join(' · '));link(side,'פתיחת קובץ מקורי',driveView(x.id));
     }
     if(pair.preferred)el(detail,'p','המקור הרשמי העדכני יותר לפי תאריכים מאומתים: '+(pair.preferred===pair.left.id?pair.left.name:pair.right.name));
     for(const d of pair.differences||[]){el(detail,'b',d.field);const row=el(detail,'div','','mx-compare-sides');for(const x of [d.left,d.right]){const n=el(row,'div');el(n,'p',x.value+' '+x.unit);el(n,'small',x.ref);link(n,'מקור',driveView(x.fileId))}}
    }
   }
   for(const x of entries.filter(x=>group==='הכול'||group==='קבצים בתיק'&&x.file||x.group===group||x.groups?.includes(group))){
    const b=x.file?link(box,'',x.url):button(box,'',()=>open(x),'mx-document');if(x.file)b.className='mx-document';
    const label=el(b,'span');el(label,'b',P.title(x.title,(x.file?"("+P.classification(x.file)+") ":"")+itemLabel(x)));el(label,'small',[x.group,x.source].filter(Boolean).join(' · '));
    el(b,'span',(x.date?x.when+' · ':'')+age(x.date));el(b,'b',x.file?(P.documentFileId(x.file)!==x.file.id?'פתיחת עותק מאומת ↗':'פתיחת קובץ מקורי ↗'):'לצפייה ‹');
    if(x.file&&x.group==='שרטוטים'&&ctx.edit)button(box,'כלי מדידה · '+x.title,()=>open(x),'btn');
   }
  }
  for(const g of groups){const b=button(bar,g,()=>filter(g),'btn');if(['שרטוטים','רישוי','תוכניות','זכויות'].includes(g)){
   const related=pairs.filter(pair=>comparisonGroups[pair.type]?.includes(g));const color=related.some(x=>x.color==='red')?'red':related.length&&related.every(x=>x.color==='green')?'green':'gray';b.classList.add('mx-compare-'+color);b.title=color==='red'?'נמצאו פערים':color==='green'?'זהות מאומתת':'אין די מידע להשוואה'
  }}
  filter(groups.includes(state.filter)?state.filter:count?'קבצים בתיק':'הכול');
 };
 function open(x){
  state.open=x.id;host.replaceChildren();
  const view=el(host,'div','','mx-view');
  button(view,'← חזרה לרשימת השרטוטים',()=>{show();host.scrollIntoView({block:'start'})},'primary');
  el(view,'h2',P.title(x.title,(x.file?"("+P.classification(x.file)+") ":"")+itemLabel(x)));el(view,'small',[x.source,(x.date?x.when+' · ':'')+age(x.date)].filter(Boolean).join(' · '));
  const tools=el(view,'div','','mx-select');
  if(x.url&&(x.text||x.file||x.visual||ctx.E.pdf(x.url)))link(tools,x.file?'פתיחה בדרייב ↗':'פתיחה במקור',x.url);
  if(x.file&&P.documentFileId(x.file)!==x.file.id)link(tools,'הקובץ המקורי בדרייב',driveView(x.file.id));
  if(x.file?.publicOrigin&&ctx.E.pdf(x.file.publicOrigin))link(tools,'מקור ציבורי',x.file.publicOrigin);
  if(x.visual)ctx.render(view,x.visual);
  else{
   if(x.text)el(view,'p',x.text);
   if(x.file&&root.EstateSheet&&x.group==='שרטוטים'){
    root.EstateSheet.open(view,tools,x,ctx,ui);
   }else if(x.file||ctx.E.pdf(x.url)){
    link(view,'פתיחה בחלון נפרד',x.url);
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
const api={age,list,paint,fileGroup,indexedGroups,driveView,provenance,itemLabel};
if(typeof module!=='undefined')module.exports=api;else root.EstatePlanList=api;
})(globalThis);
