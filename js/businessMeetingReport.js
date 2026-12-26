// Card-scoped guide and paginated RTL client report. No internal notes in the PDF.
(function(root){
'use strict';
function guide(biz, sheet){
 const fields = new Map();
 for(const f of sheet.facts)fields.set(f.label,f.value||'');
 for(const w of sheet.worksheet)fields.set(w.label,w.values.join(' · '));
 const more=['שטח','עובדים','מחיר מבוקש','סיבת מכירה','תפקיד הבעלים','מה כלול במכירה','קשיים וסיכונים'];
 const sector=[biz.field,biz.subcategory,biz.category,biz.internal_name,biz.short_description].join(' ');
 if(/חנות|קיוסק|מסחר|קמעונ|סיטונ/.test(sector))more.push('שטח מסחר ומחסן','תנועת לקוחות','מלאי איטי','תנאי ספקים');
 if(/מסעד|קפה|מאפי|קייטרינג|מזון/.test(sector))more.push('מקומות ישיבה','עלות חומרי גלם','משלוחים ועמלות','כשרות');
 if(/מפעל|ייצור|תעשיי/.test(sector))more.push('קיבולת ייצור','מכונות ותחזוקה','צבר הזמנות');
 if(/קרקע|מגרש|נדל|שטחים/.test(sector))more.push('שטח בנוי ושטח קרקע','בעלות וזכויות','היתרים ושימושים');
 if(/קליניק|רפוא|טיפול|אסתט/.test(sector))more.push('סוגי טיפולים','לקוחות חוזרים','ציוד ורישוי');
 if(/שירות|תוכנה|ייעוץ/.test(sector))more.push('חוזים מתמשכים','הכנסות חוזרות','תלות בלקוחות מרכזיים');
 for(const k of more)if(!fields.has(k))fields.set(k,k==='סיבת מכירה'?biz.sale_reason||'':'');
 return Array.from(fields,([label,value])=>({label,value}));
}
function sections(report){
 return [['עיקרי הפגישה',report.summary],['נתונים שנמסרו',report.fields],
 ['החלטות והסכמות',report.decisions],['נושאים לבירור',report.questions],
 ['מסמכים שהתבקשו',report.documents],['המשך טיפול',report.next]].filter(([,v])=>v?.length);
}
function lines(ctx,s,width){
 const result=[];
 for(const p of String(s).trim().split(/\n+/)){
  let line='';
  for(let word of p.trim().split(/\s+/)){
   const joined=line?line+' '+word:word;
   if(ctx.measureText(joined).width<=width){line=joined;continue}
   if(line)result.push(line);
   line='';
   for(const ch of word){
    if(line&&ctx.measureText(line+ch).width>width){result.push(line);line=''}
    line+=ch;
   }
  }
  if(line)result.push(line);
 }
 return result;
}
// Logical page 794 x 1123, rendered at 2.5x. Layout by measured lines, not a sliced screenshot.
function draw(canvas,report,name,date,addPage,logo){
 const c=canvas.getContext('2d'),scale=2.5;
 canvas.width=Math.ceil(794*scale); canvas.height=Math.ceil(1123*scale);
 c.scale(scale,scale);c.direction='rtl';c.textAlign='right';c.textBaseline='alphabetic';
 const navy='#112940',gold='#a47931',ink='#172e40';
 function font(size,bold=false){c.font=(bold?'bold ':'')+size+'px Arial, "DejaVu Sans", sans-serif'}
 function box(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
 function text(t,x,y,color=ink){c.fillStyle=color;c.fillText(t,x,y)}
 let y=0,page=0;
 function begin(){
  page++;box(0,0,794,1123,'white');box(0,0,794,9,gold);
  font(32,true);text('סיכום פגישה',737,75,navy);
  if(logo?.naturalWidth){
    const ratio=Math.min(130/logo.naturalWidth,59/logo.naturalHeight);
    c.drawImage(logo,54,32,logo.naturalWidth*ratio,logo.naturalHeight*ratio);
  }else{font(34,true);text('BSD',136,74,gold)}
  font(20,true);let sub=lines(c,name,500);
  y=118;
  for(const line of sub){text(line,737,y);y+=27}
  font(18);text(date,194,118);box(56,y,681,1,'#c9d3d8');y+=24;
  box(56,1054,681,1,gold);font(16,true);text('BSD  |  תיווך עסקים בישראל',737,1085,navy);
  font(16);text('עמוד '+page,135,1085);
 }
 function room(h){if(y+h>1030){addPage(canvas);begin()}}
 function heading(title){
  room(98);font(23,true);box(731,y,6,27,gold);text(title,718,y+22,navy);y+=48;
 }
 begin();
 for(const [title,v] of sections(report)){
  heading(title);
  if(Array.isArray(v)){
   let row=0;
   for(const f of v){
    font(19,true);const labels=lines(c,f.label,194);
    font(19);const values=lines(c,f.value,424);
    let offset=0,n=Math.max(labels.length,values.length);
    while(offset<n){
     if(y+Math.min(846,Math.min(n-offset,28)*28+20)>1030)headingOnNewPage();
     const count=Math.min(n-offset,Math.max(1,Math.floor((1030-y-20)/28)));
     const h=count*28+20;
     box(56,y,681,h,row%2?'#ffffff':'#f0f4f6');
     for(let i=0;i<count;i++){
      font(19,true);text(labels[offset+i]||'',722,y+29+i*28,navy);
      font(19);text(values[offset+i]||'',498,y+29+i*28);
     }
     y+=h;offset+=count;
    }
    row++;
   }
  }else{
   font(20);
   for(const line of lines(c,v,675)){
    if(y+32>1030)headingOnNewPage();
    font(20);text(line,737,y+21);y+=32;
   }
  }
  y+=22;
  function headingOnNewPage(){addPage(canvas);begin();heading(title+' · המשך')}
 }
 addPage(canvas);
}
async function pdf(report,name,date){
 await root.__bsdPdfLibsPromise;
 await document.fonts.ready;
 const logo=new Image();logo.src='assets/meeting-prep-logo.png';
 try{await logo.decode()}catch{}
 const doc=new root.jspdf.jsPDF({unit:'mm',format:'a4',compress:true});
 doc.setProperties({title:'BSD Meeting '+date,author:'BSD Business Brokers Israel'});
 let pages=0;
 draw(document.createElement('canvas'),report,name,date,c=>{
  if(pages++)doc.addPage();
  doc.addImage(c.toDataURL('image/jpeg',0.97),'JPEG',0,0,210,297);
 },logo);
 return doc.output('blob');
}
root.BizMeetingReport={guide,sections,draw,pdf};
})(globalThis);
