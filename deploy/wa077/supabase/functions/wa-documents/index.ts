// Bearer link in a POST body, never in the query string. Only the digest is stored.
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import {digest,validActivationToken} from '../_shared/portal-security.ts';
import {createStore} from '../_shared/whatsapp-store.ts';
import {saleFiles} from '../_shared/wa-files.ts';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const store=createStore(db);
const headers={'Access-Control-Allow-Origin':'https://baruchezon.github.io','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'};
Deno.serve(async(req)=>{
 const denied=()=>new Response('{"ok":false}',{status:410,headers});
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='POST')return denied();
 try{
  const {token}=await req.json();if(!validActivationToken(token))return denied();
  const {data:x}=await db.from('wa_delivery_links').select('*').eq('token_hash',await digest(token)).is('revoked_at',null).gt('expires_at',new Date().toISOString()).maybeSingle();
  if(!x?.message_id||!x.files?.length)return denied();
  const {data:m}=await db.from('whatsapp_messages').select('status').eq('id',x.message_id).maybeSingle();
  if(!['accepted','sent','delivered','read'].includes(m?.status))return denied();
  const r=await store.record(x.record_table,x.record_id),p=await store.profile(x.actor_id);
  if(!r||r.is_archived||!p||p.status!=='active')return denied();
  if(r.table==='brokers'&&(await db.from('brokers').select('status').eq('id',r.id).single()).data?.status!=='פעיל')return denied();
  const files=x.files;
  if(x.purpose==='sale'){
   const live=await saleFiles(db,x.actor_id,r,files[0].biz,files.map((f:any)=>f.id));
   if(!live||files.some((f:any)=>!live.some((g:any)=>g.id===f.id&&g.path===f.path)))return denied();
  }else if(!['admin','manager'].includes(p.role))return denied();
  if(x.purpose==='signed'&&(r.agreement_status!=='יש הסכם חתום'||(await db.from(r.table).select('agreement_pdf_path').eq('id',r.id).single()).data?.agreement_pdf_path!==files[0].path))return denied();
  if(x.purpose==='anonymous'){
   const a=await db.from('businesses').select('id').in('id',files.map((f:any)=>f.biz)).eq('is_archived',false);
   if(a.data?.length!==files.length)return denied();
  }
  if(x.purpose==='presentations'){
   if(!['יש הסכם חתום','נשלח הסכם לחתימה'].includes(r.agreement_status))return denied();
   const a=await db.from('businesses').select('id,anon_presentation_path').in('id',files.map((f:any)=>f.biz)).eq('is_archived',false);
   if(!a.data||files.some((f:any)=>!a.data.some((g:any)=>g.id===f.biz&&g.anon_presentation_path===f.path)))return denied();
  }
  const versions=await Promise.all(files.map((f:any)=>store.objectInfo(f.path)));
  if(files.some((f:any,i:number)=>!f.version||f.version!==versions[i]?.version))return denied();
  const ttl=Math.min(180,Math.floor((Date.parse(x.expires_at)-Date.now())/1000));
  if(ttl<1)return denied();
  const links=await Promise.all(files.map(async(f:any)=>({name:f.name,url:await store.signedUrl(f.path,ttl,f.name)})));
  return new Response(JSON.stringify({ok:true,links,language:r.language==='en'||files.every((v:any)=>/^BSD Document [0-9]+[.]pdf$/.test(v.name))?'en':'he'}),{headers});
 }catch{return denied()}
});
