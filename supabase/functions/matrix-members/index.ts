import { createClient } from "npm:@supabase/supabase-js@2.117.2";
const base=Deno.env.get("SUPABASE_URL")!;
const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db=createClient(base,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const web="https://baruchezon.github.io/BSD-CRM/";
const origin=new URL(web).origin;
const enter=web+"real-estate.html",join=web+"matrix-join.html";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{headers,status});
const error=(code:string,status=400)=>reply({error:code},status);
const uuid=(s:unknown)=>typeof s==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const emailOf=(s:unknown)=>String(s??"").trim().toLowerCase();
const validEmail=(s:string)=>s.length<=254&&/^[a-z0-9._+'%-]+@[a-z0-9.-]+[.][a-z]{2,63}$/.test(s);
const phoneOf=(s:string)=>{
 let n=s.trim().replace(/[ ().-]/g,"");
 if(/^0[23489]\d{7}$|^0[57]\d{8}$/.test(n))n="+972"+n.slice(1);
 if(/^972\d{8,9}$/.test(n))n="+"+n;
 return /^\+[1-9]\d{8,14}$/.test(n)?n:"";
};
const hex=(bytes:Uint8Array)=>Array.from(bytes,n=>n.toString(16).padStart(2,"0")).join("");
const hash=async(s:string)=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))));
const iso=(ms=0)=>new Date(Date.now()+ms).toISOString();
const inviteCols="id,email,full_name,phone,level,created_at,expires_at,state,channel,delivery,last_delivery,invited_by";
const memberCols="id,full_name,email,phone,role,status,must_change_password";
function checked<T>(r:{error:unknown;data:T}):T{if(r.error)throw Error("database");return r.data}
async function manager(id:string){
 const p=checked(await db.from("profiles").select("id,role,status,must_change_password").eq("id",id).maybeSingle());
 return p?.role==="admin"&&p.status==="active"&&!p.must_change_password;
}
const clean=(s:string)=>s.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]||""));
async function mail(to:string,text:string,url:string,caption:string){
 const api=Deno.env.get("RESEND_API_KEY");if(!api)return false;
 const html='<div dir="rtl" style="font:18px/1.7 Arial;color:#102620"><h2>MATRIX</h2><p>'+clean(text).replaceAll("\n","<br>")+'</p><a style="display:inline-block;background:#102620;color:#efce89;padding:12px 24px;border-radius:8px" href="'+clean(url)+'">'+caption+'</a><p>צוות BSD</p></div>';
 const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"authorization":"Bearer "+api,"content-type":"application/json"},body:JSON.stringify({from:"MATRIX | BSD <info@bsd-bbi.co.il>",to:[to],subject:"כניסה למערכת MATRIX",text:text+"\n"+url,html}),signal:AbortSignal.timeout(12000)});
 return r.ok&&!!(await r.json()).id;
}
async function sendActivation(row:any){
 if(!row||row.state!=="pending"||row.expires_at<=iso()||!await manager(row.invited_by))return false;
 const secret=hex(crypto.getRandomValues(new Uint8Array(32))),digest=await hash(secret);
 const sent=checked(await db.from("matrix_invitations").update({token_hash:digest,valid_until:iso(3600000),last_email:iso(),mail_count:row.mail_count+1})
   .eq("id",row.id).eq("state","pending").eq("mail_count",row.mail_count).lt("mail_count",12)
   .gt("expires_at",iso()).or("last_email.is.null,last_email.lt."+iso(-60000)).select("id").maybeSingle());
 if(!sent)return false;
 const text="שלום "+row.full_name+",\nהוזמנת למערכת הנדל״ן של BSD. שם המשתמש שלך הוא "+row.email+".\nיש לפתוח את הקישור האישי בתוך שעה. המערכת תציע סיסמה חזקה. יש לשמור אותה במקום בטוח ואז להיכנס עם האימייל והסיסמה.\nאם לא ציפית להזמנה, אפשר להתעלם ממנה.";
 return mail(row.email,text,join+"#activate="+secret,"הפעלת החשבון");
}
async function activate(body:any){
 if(typeof body.token!=="string"||!/^[a-f0-9]{64}$/.test(body.token)||typeof body.password!=="string"||body.password.trim().length<14||new TextEncoder().encode(body.password).length>72)return error("invalid_activation");
 const digest=await hash(body.token);
 const ticket=checked(await db.from("matrix_invitations").update({state:"processing",token_hash:null,valid_until:null})
  .eq("token_hash",digest).eq("state","pending").gt("expires_at",iso()).gt("valid_until",iso()).select(inviteCols).maybeSingle());
 if(!ticket)return error("expired");
 if(!await manager(ticket.invited_by)){
  await db.from("matrix_invitations").update({state:"cancelled"}).eq("id",ticket.id);return error("expired");
 }
 // No takeover of registered accounts, including an account created after the invite.
 const result=await db.auth.admin.createUser({email:ticket.email,password:body.password,email_confirm:true,app_metadata:{matrix_invite:ticket.id}});
 if(result.error||!result.data.user){
  await db.from("matrix_invitations").update({state:"pending"}).eq("id",ticket.id).eq("state","processing");
  return error("registration_failed");
 }
 const member=result.data.user.id;
 const done=await db.rpc("matrix_finish_invite",{ticket:ticket.id,new_member:member});
 if(done.error||done.data!==ticket.level)return error("pending_review",409);
 return reply({ok:true,email:ticket.email});
}
Deno.serve(async req=>{
 if(req.headers.get("origin")&&req.headers.get("origin")!==origin)return error("origin",403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST"||!req.headers.get("content-type")?.includes("application/json"))return error("method",405);
 try{
  const raw=await req.text();if(raw.length>4500)return error("size");
  const body=JSON.parse(raw),action=body?.action;
  // Anonymous activation requires proof of control of the invited mailbox.
  if(action==="activate")return await activate(body);
  if(action==="request"){
   if(!uuid(body.id)||!validEmail(emailOf(body.email)))return error("invalid_activation");
   const inv=checked(await db.from("matrix_invitations").select(inviteCols+",mail_count").eq("id",body.id).eq("state","pending").eq("email",emailOf(body.email)).maybeSingle());
   if(inv)await sendActivation(inv);
   return reply({ok:true});
  }
  const auth=req.headers.get("authorization")||"";
  if(!/^Bearer [\w.-]+$/i.test(auth))return error("denied",401);
  const {data:{user},error:invalid}=await db.auth.getUser(auth.slice(7));
  if(invalid||!user||!await manager(user.id))return error("denied",403);
  const actor=user.id;
  if(action==="list"){
   const [people,levels,invites,events]=await Promise.all([
    db.from("profiles").select(memberCols).order("full_name"),
    db.from("estate_team").select("member,level"),
    db.from("matrix_invitations").select(inviteCols).in("state",["pending","processing"]).order("created_at",{ascending:false}),
    db.from("matrix_member_events").select("event,at,member,detail").not("member","is",null).order("at",{ascending:false}).limit(250)
   ]);
   const access=new Map(checked(levels)?.map(x=>[x.member,x.level]));
   return reply({people:checked(people)?.map(x=>({...x,level:x.role==="admin"?"admin":access.get(x.id)||"none"})),pending:checked(invites),events:checked(events)});
  }
  if(action==="prepare"){
   const email=emailOf(body.email),full_name=String(body.full_name||"").trim().replace(/\s+/g," "),phone=phoneOf(String(body.phone||"")),level=body.level;
   if(!validEmail(email)||full_name.length<2||full_name.length>100||/[<>\u0000-\u001f]/.test(full_name)||!["read","edit"].includes(level)||(body.phone&&!phone))return error("invalid");
   const match=checked(await db.from("profiles").select("id").ilike("email",email.replace(/[%_]/g,"\\$&")).limit(1));
   if(match?.length)return error("existing",409);
   const r=await db.from("matrix_invitations").insert({email,full_name,phone,level,invited_by:actor}).select("id").single();
   if(r.error?.code==="23505")return error("duplicate",409);
   return reply({ok:true,id:checked(r)?.id});
  }
  if(!uuid(body.id))return error("invalid");
  if(action==="permission"){
   const result=await db.rpc("matrix_set_access",{actor_id:actor,member_id:body.id,requested:body.level,previous:body.previous});
   if(result.error||result.data!==body.level)return error("changed",409);
   return reply({ok:true,level:result.data});
  }
  if(action==="cancel"){
   const result=checked(await db.from("matrix_invitations").update({state:"cancelled",token_hash:null,valid_until:null}).eq("id",body.id).eq("state","pending").select("id").maybeSingle());
   if(!result)return error("changed",409);
   checked(await db.from("matrix_member_events").insert({actor,event:"cancel",invitation:body.id}));
   return reply({ok:true});
  }
  const channel=body.channel,existing=body.existing===true;
  if(action!=="deliver"||!["email","office","personal"].includes(channel))return error("invalid");
  let row:any;
  if(existing){
   row=checked(await db.from("profiles").select(memberCols).eq("id",body.id).eq("status","active").maybeSingle());
   const entry=checked(await db.from("estate_team").select("level").eq("member",body.id).maybeSingle());
   if(!row||(!entry&&row.role!=="admin")||row.must_change_password)return error("no_access");
   const info=await db.auth.admin.getUserById(row.id);
   if(info.error||!info.data.user?.email||emailOf(info.data.user.email)!==emailOf(row.email))return error("mismatch");
  }else{
   row=checked(await db.from("matrix_invitations").select(inviteCols+",mail_count").eq("id",body.id).eq("state","pending").gt("expires_at",iso()).maybeSingle());
   if(!row||!await manager(row.invited_by))return error("expired");
  }
  const to=phoneOf(row.phone||"");
  if(body.confirm!== (channel==="email"?row.email:to))return error("changed",409);
  const hello="שלום "+(row.full_name||"")+",\n";
  const message=existing?hello+"הגישה למערכת MATRIX פעילה. יש להיכנס עם כתובת האימייל והסיסמה הקיימות של קונקט 360.":hello+"הוזמנת למערכת MATRIX. שם המשתמש הוא כתובת האימייל שלך. יש לפתוח את הקישור, להזין את האימייל ולפתוח את הודעת האימות שתתקבל בו. במסך ההפעלה תוצע סיסמה אישית. ההזמנה בתוקף עד "+new Date(row.expires_at).toLocaleDateString("he-IL",{timeZone:"Asia/Jerusalem"})+".";
  const url=existing?enter:join+"#request="+row.id,text=message+"\n"+url;
  let delivery="accepted",link="";
  if(channel==="email"){
   const ok=existing?await mail(row.email,message,enter,"כניסה למערכת"):await sendActivation(row);
   if(!ok)return error("email_unconfirmed",409);
  }else{
   if(!to)return error("phone");
   if(channel==="personal"){
    delivery="prepared";link="https://wa.me/"+to.slice(1)+"?text="+encodeURIComponent(text);
   }else{
    if(!uuid(body.request_id))return error("invalid");
    const r=await fetch(base+"/functions/v1/whatsapp-send",{method:"POST",headers:{authorization:auth,apikey:Deno.env.get("SUPABASE_ANON_KEY")!,"content-type":"application/json"},body:JSON.stringify({action:"send_direct",phone:to,confirmed_phone:to,confirmed_service:true,client_request_id:body.request_id,text}),signal:AbortSignal.timeout(20000)});
    const out=await r.json();
    if(!r.ok||!out.ok)return error(["window_closed_use_template","opted_out","phone_in_use","english_only","disabled","no_consent"].includes(out.error)?out.error:"wa_unconfirmed",409);
    if(out.simulated||out.message_status==="simulated"||out.dry_run||out.mode==="dry_run"||out.message?.status==="dry_run")delivery="test";
   }
  }
  const event=await db.from("matrix_member_events").insert({actor,event:channel,member:existing?row.id:null,invitation:existing?null:row.id,detail:delivery});
  let logged=!event.error;
  if(!existing){
   const updated=await db.from("matrix_invitations").update({channel,delivery,last_delivery:iso()}).eq("id",row.id);
   logged=logged&&!updated.error;
  }
  return reply({ok:true,delivery,link,logged});
 }catch{return error("unconfirmed",503)}
});
