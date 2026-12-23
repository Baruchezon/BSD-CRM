(() => {
  "use strict";
  const pairing = /^#(\d{4,5})\.([A-Za-z0-9_-]{43})$/.exec(location.hash);
  history.replaceState(null, "", location.pathname);
  window.addEventListener("DOMContentLoaded", () => {
    const el = id => document.getElementById(id);
    const notice = text => { el("notice").textContent = text; };
    if (window.top !== window.self || !pairing || +pairing[1]<1024 || +pairing[1]>65535) {
      notice("בכרטיס הנכס בחרו בחידוש חיבור Google במחשב Windows. הורידו את BSDDrive.zip, חלצו ופתחו את BSDDrive.exe. הכלי יפתח את דף האישור בעצמו.");
      return;
    }
    const desktop={port:+pairing[1],nonce:pairing[2]};
    if (!window.supabase || !window.BSD_CONFIG) {
      notice("לא ניתן לטעון את קונקט. יש לפתוח את כלי החיבור מחדש.");
      return;
    }
    const sb=window.supabase.createClient(window.BSD_CONFIG.SUPABASE_URL,window.BSD_CONFIG.SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
    const loginRequired=()=>{
      notice("יש לפתוח את חשבון המנהל בדפדפן זה ולחזור לכאן. פרטי הכניסה נשארים אצלך.");
      el("consent").hidden=true;
      el("login").hidden=el("retry").hidden=false;
    };
    async function check(){
      el("login").hidden=el("retry").hidden=el("consent").hidden=true;
      try{
        const session=(await sb.auth.getSession()).data?.session;
        if(!session)return loginRequired();
        const role=await sb.rpc("estate_access");
        if(role.error)throw Error();
        if(role.data!=="admin"){notice("חידוש חיבור דרייב זמין למנהל פעיל בלבד.");return}
        notice("חשבון המנהל אומת. נדרש אישור של בעל תיקיית העסקאות.");
        el("consent").hidden=false;
      }catch{
        notice("לא ניתן לאמת כרגע את הרשאות המנהל.");
        el("retry").hidden=false;
      }
    }
    el("retry").onclick=check;
    el("approve").onclick=async()=>{
      el("approve").disabled=true;
      try{
        const session=(await sb.auth.getSession()).data?.session;
        if(!session)return loginRequired();
        const res=await fetch("https://bsd-sale-file-builder.onrender.com/api/connect360/estate/google/start",{
          method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},
          body:JSON.stringify({desktop}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(25000)
        });
        if(res.status===403)return loginRequired();
        const info=await res.json();
        if(info.code==="WEB_CONFIGURED"){
          el("consent").hidden=true;
          return notice("השרת מוגדר לחיבור ישיר. ניתן לחזור לכרטיס נכס ולבחור בחידוש חיבור Google.");
        }
        if(!res.ok)throw Error();
        const url=new URL(info.url);
        if(url.origin!=="https://accounts.google.com"||
           url.searchParams.get("redirect_uri")!=="http://127.0.0.1:"+desktop.port+"/"||
           !url.searchParams.get("state")?.startsWith(desktop.nonce+".")||
           url.searchParams.get("code_challenge_method")!=="S256")throw Error();
        location.replace(url.href);
      }catch{notice("השרת לא אישר את כתובת החיבור המקומית. יש לבדוק את זמינות השירות ולנסות שוב.")}
      finally{el("approve").disabled=false}
    };
    check();
  });
})();
