(()=>{
'use strict';
let reader;
async function library(){
 // Fetch only the pinned reader code, never a document or credentials, from the CDN.
 const get=async(name,hash)=>{
  const res=await fetch('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/'+name+'.mjs',{integrity:'sha384-'+hash,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error('library');
  return URL.createObjectURL(new Blob([await res.arrayBuffer()],{type:'text/javascript'}));
 };
 const [main,worker]=await Promise.all([get('pdf.min','+0ti2moQlmLN7WZHE2RHIf5lV8hHxhxEalN0il3YZceG26fUPyOkR0hp9daxk1i7'),get('pdf.worker.min','ToeVvShCxKc6CEvhHeMt0Q8A06pSPDbAlngO9nokrDmh914gk/pYd0N7D0a4Lz2o')]);
 try{
  const pdf=await import(main);pdf.GlobalWorkerOptions.workerSrc=worker;return pdf;
 }finally{URL.revokeObjectURL(main)}
}
async function open(view,tools,x,ctx,ui){
 const {el,link,button}=ui,f=x.file;
 const download=link(tools,'הורדת הקובץ','https://drive.google.com/uc?export=download&id='+f.id);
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
  panel.replaceChildren();msg.textContent='מציג תצוגה חלופית. אם נדרשת כניסה לדרייב, בחרו בפתיחה במקור.';
  const frame=el(panel,'iframe');frame.title=x.title;frame.referrerPolicy='no-referrer';
  frame.src=object||'https://drive.google.com/file/d/'+f.id+'/preview';
 }
 try{
  const session=(await ctx.sb.auth.getSession()).data?.session;
  if(!session||dead)throw Error('session');
  const url='https://bsd-sale-file-builder.onrender.com/api/connect360/estate/'+encodeURIComponent(ctx.asset.id)+'/media/'+f.id;
  const res=await fetch(url,{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store',redirect:'error',signal:AbortSignal.any([stop.signal,AbortSignal.timeout(50000)])});
  if(!res.ok)throw Error('media');
  const blob=await res.blob();if(dead)return;
  if(!/^(application\/pdf|image\/(png|jpeg|webp))$/.test(blob.type)||blob.size>26000000)throw Error('type');
  object=URL.createObjectURL(blob);download.href=object;download.download=f.name;download.removeAttribute('target');
  if(blob.type==='application/pdf'){
   reader??=library().catch(e=>{reader=null;throw e});
   const pdf=await reader;if(dead)return;
   job=pdf.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false,enableXfa:false,useWasm:false,maxImageSize:64000000,stopAtErrors:true});
   doc=await job.promise;
  }else bitmap=await createImageBitmap(blob);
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
