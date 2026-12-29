'use strict';
(() => {
  const button=document.getElementById('choose'),status=document.getElementById('status');
  let config=null,loaded=false,busy=false;
  const assetId=new URLSearchParams(location.search).get('adopt');
  const adopting=/^[a-f0-9-]{36}$/i.test(assetId||'');
  const adoption={staging:null,folder:null,received:null,generated:null};
  const mode=document.getElementById('adopt-mode'),staged=document.getElementById('adopt-staged'),review=document.getElementById('adopt-review'),apply=document.getElementById('adopt-apply'),reset=document.getElementById('adopt-reset');
  const labels={staging:'תיקיית הכנת קליטה',folder:'תיק הנכס',received:'קבצים שהתקבלו',generated:'קבצים שנוצרו'};
  const names={};
  let activeChoice=null;
  if(adopting)mode.hidden=false;
  const nextChoice=()=>staged.checked&&!adoption.staging?'staging':!adoption.folder?'folder':!adoption.received?'received':!adoption.generated?'generated':null;
  function updateAdoption(){
    const next=nextChoice();
    review.textContent=Object.keys(labels).filter(k=>adoption[k]).map(k=>labels[k]+': '+names[k]).join(' | ');
    staged.disabled=Object.values(adoption).some(Boolean);
    apply.hidden=!!next;apply.disabled=busy;reset.hidden=!Object.values(adoption).some(Boolean);
    button.textContent=next?'בחירת '+labels[next]:'כל התיקיות נבחרו';
    button.disabled=!loaded||!next||busy;
  }
  staged.onchange=()=>{if(adopting&&config?.rootSelected)updateAdoption()};
  reset.onclick=()=>{if(busy)return;Object.keys(adoption).forEach(k=>{adoption[k]=null;delete names[k]});updateAdoption()};
  apply.onclick=async()=>{
    if(!adopting||busy||nextChoice()||!confirm('לשייך את התיק שנבחר לכרטיס הנכס, ללא העברה או יצירה של קבצים?'))return;
    busy=true;apply.disabled=true;button.disabled=true;reset.disabled=true;
    try{
      const result=await post('/api/estate/'+encodeURIComponent(assetId)+'/drive-adopt',{...adoption,confirm:true});
      if(result.status!=='EXISTING_FOLDER_ADOPTED')throw Error('השיוך לא אומת');
      say('התיק ושתי תיקיות המקור שויכו ואומתו. לא הועברו קבצים. ניתן לחזור לכרטיס במטריקס.');
      apply.hidden=true;mode.querySelector('label').hidden=true;reset.hidden=true;button.hidden=true;review.textContent='מלאי הקבצים טרם נרשם; הרשאת תיקייה אינה הרשאה לקבצים בתוכה.';
    }catch(e){say(e.message);busy=false;reset.disabled=false;updateAdoption()}
  };
  function say(message){status.textContent=message}
  async function post(path,body){
    const r=await fetch(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error'});
    const data=await r.json();if(!r.ok)throw Error(data.error||'הפעולה לא הושלמה');return data;
  }
  async function prepare(){
    config=await post('/api/drive/picker-token',{});
    button.textContent=config.rootSelected?'בחירת תיקיות ומסמכים מורשים':'בחירת תיקיית העסקאות';
    say(config.rootSelected?'תיקיית העסקאות מורשית. בחר כעת את תיקיות הנכסים, תיקיות המשנה והמסמכים הקיימים הדרושים.':'יש לבחור מתוך BSD נדל״ן את התיקייה עסקאות בלבד.');
    button.disabled=!loaded;
    if(adopting&&config.rootSelected){
      updateAdoption();
      say('בחר את תיק הנכס ואת שתי מחיצות המקור. אם התיק בתוך תיקיית הכנת קליטה, סמן זאת לפני הבחירה.');
    }
  }
  async function selected(data){
    if(data.action===google.picker.Action.CANCEL){button.disabled=false;busy=false;config=null;await prepare().catch(e=>say(e.message));return}
    if(data.action!==google.picker.Action.PICKED)return;
    try{
      const ids=(data.docs||[]).map(d=>d.id);
      if(!config.rootSelected&&(ids.length!==1||ids[0]!==config.root))throw Error('יש לבחור את תיקיית העסקאות בלבד. לא ניתנה גישה לתוכן מחוץ לתיקייה במטריקס.');
      const result=await post('/api/drive/picker-selection',{ids});
      if(adopting&&config.rootSelected){
        if(ids.length!==1||!activeChoice||activeChoice!==nextChoice())throw Error('בחר תיקייה אחת מתאימה');
        if(Object.values(adoption).includes(ids[0])||ids[0]===config.root)throw Error('יש לבחור תיקייה שונה');
        adoption[activeChoice]=ids[0];names[activeChoice]=String(data.docs[0].name||'תיקייה שנבחרה');
        activeChoice=null;busy=false;config=null;await prepare();return;
      }
      const wasRoot=config.rootSelected;config=null;busy=false;
      await prepare();
      say(wasRoot?'אומתה גישה ל '+result.count+' פריטים שנבחרו בתוך העסקאות. אפשר לבחור פריטים נוספים.':'תיקיית העסקאות אומתה. כעת יש לבחור את תיקיות המשנה והמסמכים הדרושים.');
    }catch(e){say(e.message);config=null;button.disabled=false}
    finally{busy=false}
  }
  button.onclick=async()=>{
    if(!loaded||busy)return;
    busy=true;button.disabled=true;
    try{
      // Refresh browser token only when owner opens Picker; do not store it.
      await prepare();button.disabled=true;
      const g=google.picker,view=new g.DocsView(config.rootSelected&&!adopting?g.ViewId.DOCS:g.ViewId.FOLDERS);
      activeChoice=adopting&&config.rootSelected?nextChoice():null;
      const parent=activeChoice==='folder'?(adoption.staging||config.root):['received','generated'].includes(activeChoice)?adoption.folder:config.root;
      view.setIncludeFolders(true);view.setSelectFolderEnabled(true);view.setParent(config.rootSelected?parent:config.rootParent);
      const builder=new g.PickerBuilder().addView(view).setAppId(config.appId).setDeveloperKey(config.apiKey).setOAuthToken(config.accessToken).setOrigin(location.origin).setCallback(data=>{selected(data).catch(()=>{say('לא ניתן לאמת את הבחירה');busy=false;button.disabled=false;config=null})}).enableFeature(g.Feature.NAV_HIDDEN);
      if(config.rootSelected&&!adopting)builder.enableFeature(g.Feature.MULTISELECT_ENABLED);
      builder.build().setVisible(true);
    }catch(e){say(e.message);config=null;busy=false;button.disabled=false}
  };
  try{gapi.load('picker',{callback:()=>{loaded=true;prepare().catch(e=>say(e.message))},onerror:()=>say('Google Picker אינו זמין'),timeout:15000,ontimeout:()=>say('Google Picker אינו זמין')})}catch{say('Google Picker אינו זמין')}
})();
