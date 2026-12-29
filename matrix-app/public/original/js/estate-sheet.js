(()=>{
'use strict';
async function open(view,tools,x,ctx,ui){
 const {el,link,button}=ui,f=x.file;
 const url='/api/estate/'+encodeURIComponent(ctx.asset.id)+'/media/'+encodeURIComponent(f.id);
 const download=el(tools,'a','הורדה דרך MATRIX');download.href=url;download.rel='noopener noreferrer';download.target='_blank';
 if(/\.pdf$/i.test(f.name)){el(view,'p','פתחו את ה-PDF המקורי בדרייב. למדידה בתוך MATRIX העלו גיליון כתמונה; הצגת PDF משובצת אינה זמינה בהגדרות האבטחה הנוכחיות.');return}
 if(!/\.(pdf|jpe?g|png|webp)$/i.test(f.name)){
  el(view,'p',/\.sgn$/i.test(f.name)?'קובץ חתימה נלווה. לצפייה בתוכנית בחרו בקובץ המקור.':'לצפייה בקובץ המקור הורידו אותו לתוכנה תומכת. למדידה בכרטיס בחרו בתוכנית PDF או בתמונה.');
  return;
 }
 const msg=el(view,'p','פותח את הקובץ מתיק הנכס…'),panel=el(view,'div');
 let doc,object,task,job,bitmap,dead=false;
 const stop=new AbortController();
 const watch=new MutationObserver(()=>{
  if(view.isConnected)return;
  watch.disconnect();dead=true;stop.abort();task?.cancel();job?.destroy().catch(()=>{});bitmap?.close();
  if(object)URL.revokeObjectURL(object);
 });
 watch.observe(document.body,{childList:true,subtree:true});
 function fallback(){
  if(dead)return;
  panel.replaceChildren();msg.textContent='לא ניתן לפתוח תצוגה בתוך MATRIX. בחרו בפתיחה במקור בדרייב.';
 }
 try{
  const res=await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.any([stop.signal,AbortSignal.timeout(50000)])});
  if(!res.ok)throw Error('media');
  const blob=await res.blob();if(dead)return;
  if(!/^image\/(png|jpeg|webp)$/.test(blob.type)||blob.size>26000000)throw Error('type');
  object=URL.createObjectURL(blob);download.href=object;download.download=f.name;download.removeAttribute('target');
  bitmap=await createImageBitmap(blob);
  if(dead){bitmap?.close();return}
  const count=doc?.numPages||1,nav=el(panel,'div','','mx-select');
  let page=1,busy=false;
  const prev=button(nav,'הקודם',()=>paint(page-1)),pick=el(nav,'select'),next=button(nav,'הבא',()=>paint(page+1));
  pick.setAttribute('aria-label','בחירת עמוד');
  for(let i=1;i<=count;i++)pick.add(new Option('עמוד '+i+' מתוך '+count,i));
  pick.onchange=()=>paint(+pick.value);
  const zoom=button(nav,'הגדלה',()=>{const on=box.classList.toggle('wide');zoom.textContent=on?'התאמה למסך':'הגדלה'});
  const box=el(panel,'div','','mx-paper'),canvas=el(box,'canvas');
  const actions=el(panel,'div','','mx-select'),holder=el(panel,'div');
  const start=button(actions,'פתיחת העמוד למדידה ולסיור',async()=>{
   if(busy||dead)return;
   busy=true;controls();msg.textContent='מכין את הגיליון למדידה…';
   try{
    const visual=await ctx.saveSheet(x,page,canvas);
    if(dead)return;
    if(!ctx.visuals.some(v=>v.id===visual.id))ctx.visuals.push(visual);
    msg.textContent='הגיליון נשמר. כיילו לפי מידה ידועה באותו עמוד לפני מדידה.';
    holder.replaceChildren();ctx.render(holder,visual);box.hidden=true;zoom.hidden=true;
    holder.scrollIntoView({block:'start'});
   }catch{msg.textContent='שמירת הגיליון לא אומתה. פתחו שוב את הכרטיס ונסו שנית.'}
   finally{busy=false;controls()}
  });
  start.hidden=!ctx.edit;
  function controls(){
   pick.value=String(page);pick.disabled=busy;prev.disabled=busy||page===1;next.disabled=busy||page===count;start.disabled=busy;
  }
  async function paint(n){
   if(busy||dead||n<1||n>count)return;
   busy=true;page=n;controls();holder.replaceChildren();box.hidden=false;zoom.hidden=false;box.scrollTo(0,0);msg.textContent='טוען עמוד '+n+'…';
   try{
    const sheet=doc&&await doc.getPage(n);if(dead)return;
    const size=sheet?sheet.getViewport({scale:1}):bitmap;
    const scale=Math.min(sheet?5:1,3300/Math.max(size.width,size.height));
    const viewport=sheet?.getViewport({scale});
    canvas.width=Math.ceil(size.width*scale);canvas.height=Math.ceil(size.height*scale);
    const canvasContext=canvas.getContext('2d');
    if(sheet){
     task=sheet.render({canvasContext,viewport});await task.promise;task=null;sheet.cleanup();
    }else canvasContext.drawImage(bitmap,0,0,canvas.width,canvas.height);
    msg.textContent='למדידה בחרו גיליון עם מידה ידועה. סיור מתאים לתוכנית קומה בלבד.';
   }catch{fallback()}finally{busy=false;controls()}
  }
  await paint(1);
 }catch{fallback()}
}
window.EstateSheet={open};
})();
