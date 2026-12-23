/* Private, read-only Google Drive photos belonging to the exact business card. */
(function(){
 'use strict';
 const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i, fileId=/^[a-z\d_-]{10,128}$/i;
 const el=(tag,props={},children=[])=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k==='style')n.style.cssText=v;else if(k==='text')n.textContent=v;else n[k]=v;}n.append(...children);return n;};
 const btn=(text,fn)=>el('button',{type:'button',className:'btn btn-ghost',text,onclick:fn,style:'min-height:44px;padding:8px 12px;font-size:15px;cursor:pointer'});
 const route=id=>'/api/connect360/businesses/'+encodeURIComponent(id)+'/photos';
 async function request(path,timeout=45000){
  const origin=new URL(window.BSD_CONFIG?.CONNECTED_DOCUMENTS_API_URL||'');
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.search||origin.hash)throw Error('החיבור לדרייב אינו מוגדר');
  const {data,error}=await window.supabaseClient.auth.getSession();if(error||!data?.session?.access_token)throw Error('נדרשת התחברות מחדש');
  const res=await fetch(new URL(path,origin.origin),{headers:{Authorization:'Bearer '+data.session.access_token},credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(timeout)});
  if(res.status===401)throw Error('נדרשת התחברות מחדש');if(res.status===403)throw Error('אין הרשאה לצפות בתמונות העסק');if(!res.ok)throw Error('לא ניתן לקרוא תמונות מגוגל דרייב כרגע');return res;
 }
 async function list(id){if(!uuid.test(id))throw Error('מזהה עסק אינו תקין');const result=await (await request(route(id))).json();return {...result,photos:(result.photos||[]).filter(p=>fileId.test(p.id)&&/^image\//.test(p.mimeType))};}
 function original(p){return 'https://drive.google.com/open?id='+encodeURIComponent(p.id);}
 function mount(box,id,{onCount}={}){
  if(!box||!uuid.test(id))return;let generation=0,urls=new Set(),observers=[],pending=new Map(),queue=[],active=0,alive=true,viewer=null;
  const cleanup=()=>{generation++;observers.forEach(o=>o.disconnect());observers=[];urls.forEach(u=>URL.revokeObjectURL(u));urls.clear();pending.clear();queue.splice(0).forEach(task=>task.reject(Error('הגלריה נסגרה')));if(viewer?.open)viewer.close();};
  const watch=new MutationObserver(()=>{if(!box.isConnected){alive=false;cleanup();watch.disconnect();}});watch.observe(document.body,{childList:true,subtree:true});
  function pump(){while(active<3&&queue.length&&alive){const task=queue.shift();active++;task.run().then(task.resolve,task.reject).finally(()=>{active--;pump()});}}
  function source(p){if(!pending.has(p.id)){const g=generation;const promise=new Promise((resolve,reject)=>{queue.push({resolve,reject,run:async()=>{const blob=await (await request(route(id)+'/'+encodeURIComponent(p.id),60000)).blob();if(!alive||g!==generation)throw Error('הגלריה נסגרה');if(!blob.type.startsWith('image/'))throw Error('קובץ אינו תמונה');const url=URL.createObjectURL(blob);urls.add(url);return url;}});pump();}).catch(e=>{if(g===generation)pending.delete(p.id);throw e});pending.set(p.id,promise);}return pending.get(p.id);}
  const status=el('p',{role:'status',text:'טוען תמונות מגוגל דרייב…',style:'font-size:15px;color:#17365D;margin:8px 0'});
  const grid=el('div',{style:'display:grid;grid-template-columns:repeat(auto-fill,minmax(min(145px,100%),1fr));gap:10px;margin:8px 0 14px'});
  const refresh=btn('רענון תמונות',()=>load());
  const heading=el('div',{style:'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap'},[el('strong',{text:'תמונות העסק מגוגל דרייב',style:'font-size:16px;color:#17365D'}),refresh]);
  box.replaceChildren(heading,status,grid);
  function showViewer(photos,index){
   if(viewer?.open)viewer.close();const dialog=el('dialog',{style:'width:min(95vw,1050px);max-width:95vw;max-height:96dvh;padding:12px;border:0;border-radius:12px;background:#10233f;color:white;direction:rtl;overflow:auto'});viewer=dialog;document.body.append(dialog);
   const caption=el('strong',{style:'overflow-wrap:anywhere;font-size:16px'}),image=el('img',{style:'display:block;width:100%;height:65dvh;object-fit:contain;background:#071321;border-radius:6px',alt:'תמונת העסק'}),msg=el('div',{role:'status',style:'padding:5px;font-size:15px'}),open=el('a',{target:'_blank',rel:'noopener noreferrer',text:'פתח קובץ מקורי בדרייב',style:'color:#fff;text-decoration:underline;padding:8px'}),download=el('a',{text:'הורדה',style:'color:white;text-decoration:underline;padding:8px'});let seq=0;
   const prev=btn('הקודם',()=>{index=(index+photos.length-1)%photos.length;render()}),next=btn('הבא',()=>{index=(index+1)%photos.length;render()});
   const bar=el('div',{style:'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap'},[caption,btn('סגור',()=>dialog.close())]);
   dialog.append(bar,msg,image,el('div',{style:'display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:10px'},[prev,next,open,download]));
   async function render(){const p=photos[index],token=++seq;caption.textContent=`${index+1} מתוך ${photos.length} · ${p.name}`;image.removeAttribute('src');image.hidden=true;image.style.display='none';download.removeAttribute('href');download.hidden=true;open.href=original(p);msg.textContent='טוען תמונה…';if(!p.canPreview){msg.textContent='תצוגה מקדימה אינה נתמכת בקובץ זה. פתח את הקובץ המקורי בדרייב.';return;}try{const url=await source(p);if(seq!==token||!dialog.open)return;image.hidden=false;image.style.display='block';image.src=url;image.onerror=()=>{msg.textContent='לא ניתן להציג את התמונה. אפשר לפתוח את הקובץ המקורי בדרייב.';image.hidden=true;image.style.display='none';};download.href=url;download.download=p.name;download.hidden=false;msg.textContent='';}catch(e){if(seq===token&&dialog.open)msg.textContent=e.message||'טעינת התמונה נכשלה';}}
   dialog.addEventListener('close',()=>{seq++;dialog.remove();if(viewer===dialog)viewer=null;},{once:true});dialog.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')next.click();if(e.key==='ArrowRight')prev.click()});dialog.showModal();void render();
  }
  async function load(){cleanup();const g=generation;status.textContent='טוען תמונות מגוגל דרייב…';grid.replaceChildren();refresh.disabled=true;try{const result=await list(id);if(!alive||g!==generation)return;const photos=result.photos;onCount?.(photos.length);if(result.status==='unlinked'){status.textContent='לא נמצאה תיקייה מזוהה של העסק בגוגל דרייב. יש לשייך אותה במחולל קבצי גוגל.';return;}if(result.status==='missing'){status.textContent='לעסק אין עדיין תיקיית תמונות בגוגל דרייב.';return;}if(!photos.length){status.textContent='אין תמונות בתיקיית התמונות של העסק בגוגל דרייב.';return;}status.textContent=`${photos.length} תמונות בתיקיית העסק. לחיצה על תמונה תפתח אותה בגודל מלא.`;
   const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){observer.unobserve(entry.target);entry.target._loadPhoto?.();}}),{rootMargin:'160px'}):null;if(observer)observers.push(observer);
   photos.forEach((p,i)=>{const picture=el('img',{alt:p.name,style:'display:block;width:100%;height:120px;object-fit:contain;background:#eef2f7;border-radius:6px'});const label=el('span',{text:p.name,style:'display:block;overflow-wrap:anywhere;font-size:13px;color:#17365D;padding:5px'});const tile=el('button',{type:'button',style:'border:1px solid #d5dce5;background:white;cursor:pointer;border-radius:8px;padding:5px;min-width:0',onclick:()=>showViewer(photos,i)},[picture,label]);picture.hidden=true;picture.style.display='none';const placeholder=el('span',{text:p.canPreview?'טוען תמונה…':'פתיחה בדרייב',style:'display:block;min-height:45px;padding:10px;color:#17365D'});tile.prepend(placeholder);grid.append(tile);if(p.canPreview){tile._loadPhoto=()=>{source(p).then(url=>{if(!tile.isConnected||g!==generation)return;picture.src=url;picture.hidden=false;picture.style.display='block';placeholder.hidden=true;placeholder.style.display='none';picture.onerror=()=>{picture.hidden=true;picture.style.display='none';placeholder.hidden=false;placeholder.style.display='block';placeholder.textContent='פתח תמונה';};}).catch(()=>{if(tile.isConnected)placeholder.textContent='פתח תמונה';});};if(observer)observer.observe(tile);else tile._loadPhoto();}});
  }catch(e){if(alive&&g===generation){status.textContent=e.message||'שגיאה בטעינת התמונות מגוגל דרייב';}}finally{if(alive&&g===generation)refresh.disabled=false;}}
  void load();
 }
 window.BsdBusinessPhotos={mount,list};
})();
