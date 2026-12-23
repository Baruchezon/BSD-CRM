(() => {
  "use strict";
  const base="https://bsd-sale-file-builder.onrender.com/api/connect360/estate/google";
  window.addEventListener("DOMContentLoaded",()=>{
    const el=id=>document.getElementById(id);
    if(window.top!==window.self)return;
    const note=text=>{el("notice").textContent=text};
    let sb;
    async function connect(){
      el("login").hidden=el("retry").hidden=true;
      note("בודק את הרשאת המנהל בקונקט…");
      try{
        sb??=window.supabase.createClient(window.BSD_CONFIG.SUPABASE_URL,window.BSD_CONFIG.SUPABASE_PUBLISHABLE_KEY,
          {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
        const session=(await sb.auth.getSession()).data?.session;
        if(!session?.access_token){
          note("יש לפתוח את חשבון המנהל בקונקט בדפדפן הזה ולחזור לכאן.");
          el("login").hidden=el("retry").hidden=false;
          return;
        }
        const res=await fetch(base+"/start",{method:"POST",headers:{Authorization:"Bearer "+session.access_token},
          cache:"no-store",redirect:"error",signal:AbortSignal.timeout(35000)});
        if(res.status===403){note("רק מנהל פעיל בקונקט רשאי לחדש את החיבור.");return}
        if(!res.ok)throw Error();
        const {ticket}=await res.json();
        if(!/^[a-zA-Z0-9_-]{43}$/.test(ticket))throw Error();
        const form=document.createElement("form"),value=document.createElement("input");
        form.method="post";form.action=base+"/continue";
        value.type="hidden";value.name="ticket";value.value=ticket;
        form.append(value);document.body.append(form);
        note("פותח את מסך החיבור לדרייב…");
        form.submit();
      }catch{
        note("לא ניתן להגיע כרגע לשרת קונקט. נסו שוב בעוד דקה.");
        el("retry").hidden=false;
      }
    }
    el("retry").onclick=connect;
    connect();
  });
})();