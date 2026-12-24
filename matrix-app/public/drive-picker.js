'use strict';
(() => {
  const button=document.getElementById('choose'),status=document.getElementById('status');
  let config=null,loaded=false,busy=false;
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
  }
  async function selected(data){
    if(data.action===google.picker.Action.CANCEL){button.disabled=false;busy=false;config=null;await prepare().catch(e=>say(e.message));return}
    if(data.action!==google.picker.Action.PICKED)return;
    try{
      const ids=(data.docs||[]).map(d=>d.id);
      if(!config.rootSelected&&(ids.length!==1||ids[0]!==config.root))throw Error('יש לבחור את תיקיית העסקאות בלבד. לא ניתנה גישה לתוכן מחוץ לתיקייה במטריקס.');
      const result=await post('/api/drive/picker-selection',{ids});
      const wasRoot=config.rootSelected;config=null;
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
      const g=google.picker,view=new g.DocsView(config.rootSelected?g.ViewId.DOCS:g.ViewId.FOLDERS);
      view.setIncludeFolders(true);view.setSelectFolderEnabled(true);view.setParent(config.rootSelected?config.root:config.rootParent);
      const builder=new g.PickerBuilder().addView(view).setAppId(config.appId).setDeveloperKey(config.apiKey).setOAuthToken(config.accessToken).setOrigin(location.origin).setCallback(data=>{selected(data).catch(()=>{say('לא ניתן לאמת את הבחירה');busy=false;button.disabled=false;config=null})}).enableFeature(g.Feature.NAV_HIDDEN);
      if(config.rootSelected)builder.enableFeature(g.Feature.MULTISELECT_ENABLED);
      builder.build().setVisible(true);
    }catch(e){say(e.message);config=null;busy=false;button.disabled=false}
  };
  try{gapi.load('picker',{callback:()=>{loaded=true;prepare().catch(e=>say(e.message))},onerror:()=>say('Google Picker אינו זמין'),timeout:15000,ontimeout:()=>say('Google Picker אינו זמין')})}catch{say('Google Picker אינו זמין')}
})();
