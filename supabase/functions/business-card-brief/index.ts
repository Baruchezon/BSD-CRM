import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { stableHashInput, combineExtractions, cardEvidence, EXTRACTION_SYSTEM, EXTRACTION_TOOL } from './lib.js';

const url=Deno.env.get('SUPABASE_URL') || '';
const service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',{auth:{persistSession:false}});
const apiKey=Deno.env.get('ANTHROPIC_API_KEY') || '';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Content-Type':'application/json'};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
async function all(query:()=>any){const rows=[];for(let n=0;;n+=200){const r=await query().range(n,n+199);if(r.error)throw new Error(r.error.message);rows.push(...(r.data||[]));if((r.data||[]).length<200)return rows;}}
async function sha(value:string){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(n=>n.toString(16).padStart(2,'0')).join('');}

// Use the same authenticated, per-business document endpoint as the card. No file copies.
const driveRoute=(id:string)=>'https://bsd-sale-file-builder.onrender.com/api/connect360/businesses/'+encodeURIComponent(id)+'/documents';
async function driveRead(id:string,auth:string,fileId?:string){
  const endpoint=driveRoute(id)+(fileId?'/'+encodeURIComponent(fileId)+'?inline=1':'');
  const res=await fetch(endpoint,{headers:{Authorization:auth},redirect:'error',signal:AbortSignal.timeout(fileId?25000:10000)});
  if(!res.ok)throw Error('drive');
  return res;
}
async function driveList(id:string,auth:string){
  const {documents}=await (await driveRead(id,auth)).json();
  if(!Array.isArray(documents))throw Error('drive list');
  return documents.filter(d=>['market','full','valuation','economic'].includes(d.docType)&&/^[a-zA-Z0-9_-]{10,200}$/.test(d.id)
    &&(d.mimeType==='application/pdf'||/\.pdf$/i.test(d.name))).map(d=>({
      id:d.id,name:String(d.name),file_type:'application/pdf',file_size:d.size||0,updated_at:d.modifiedTime||null,
      drive_business:id,storage_path:'drive/'+d.id+'.pdf'
    })).sort((a,b)=>a.id.localeCompare(b.id));
}
async function collect(db:any,b:any,auth:string){
  const sourceErrors:string[]=[];
  async function safe(label:string,query:()=>any){try{return await all(query);}catch(_){sourceErrors.push(label);return [];}}
  const seller=b.seller_id && /^[0-9a-f-]{36}$/i.test(b.seller_id)?b.seller_id:null;
  const [notes,meetings,calls,leadNotes,sellerRows,files,meta,drive]=await Promise.all([
    safe('הערות העסק',()=>db.from('record_notes').select('id,note_text,created_at').eq('table_name','businesses').eq('record_id',b.id).order('id')),
    safe('פגישות העסק',()=>db.from('match_meetings').select('id,title,summary_text,raw_transcript,notes,meeting_date,updated_at').eq('business_id',b.id).is('deleted_at',null).order('id')),
    seller?safe('שיחות הליד המקושר',()=>db.from('phone_calls').select('id,ai_gist,ai_body,transcript,started_at,updated_at').or(`lead_id.eq.${seller},existing_lead_ids.cs.{${seller}}`).eq('is_test',false).order('id')):[],
    seller?safe('הערות הליד המקושר',()=>db.from('record_notes').select('id,note_text,created_at').eq('table_name','leads').eq('record_id',seller).order('id')):[],
    seller?safe('הליד המקושר',()=>db.from('leads').select('id,meeting_summary,intake_conversation_summary,intake_important_details,current_business_info').eq('id',seller).order('id')):[],
    safe('תיק המכירה',()=>db.from('business_sale_files').select('id,file_name,storage_path,file_type,file_size,document_type,extracted_data,updated_at,created_at').eq('business_id',b.id).eq('status','active').is('deleted_at',null).order('id')),
    safe('קבצים מצורפים',()=>db.from('business_file_meta').select('id,display_name,original_filename,storage_path,file_type,file_size,updated_at,created_at').eq('business_id',b.id).order('id')),
    driveList(b.id,auth).catch(()=>{sourceErrors.push('תיק המכירה בדרייב');return [];})
  ]);
  const documents=new Map();
  for(const f of [...files,...meta,...drive])if(f.storage_path && !documents.has(f.storage_path))documents.set(f.storage_path,{...f,name:f.file_name||f.display_name||f.original_filename||'מסמך העסק'});
  if(b.intake_form_path && !documents.has(b.intake_form_path))documents.set(b.intake_form_path,{storage_path:b.intake_form_path,name:'טופס פגישה ראשונה',file_type:'application/pdf',updated_at:b.intake_form_filled_at});
  const group={notes,meetings,calls,leadNotes,sellerRows,documents:[...documents.values()]};
  const sourceHash=await sha(stableHashInput(b,group));
  const text=[['מידע פנימי',b.short_description],['הערות הכרטיס',b.notes],['תקציר פנימי קודם',b.internal_business_summary],['טופס הפגישה',JSON.stringify(b.intake_details||{})],...notes.map((n:any)=>['הערה '+n.created_at,n.note_text]),...meetings.map((n:any)=>['פגישה '+n.meeting_date,[n.summary_text,n.raw_transcript,n.notes].filter(Boolean).join('\n')]),...calls.map((n:any)=>['שיחה '+n.started_at,[n.ai_gist,n.ai_body,n.transcript].filter(Boolean).join('\n')]),...leadNotes.map((n:any)=>['הערת ליד '+n.created_at,n.note_text]),...sellerRows.map((n:any)=>['מידע מהליד המקושר',JSON.stringify(n)])].filter(([,value])=>value).map(([label,value])=>label+':\n'+value);
  const facts=Object.fromEntries(['legal_name','id_number','field','category','subcategory','region','city','address','years_active','employees_count','sale_reason','annual_revenue','operating_profit','net_profit','asking_price','financials_avg_meta','brief_financial_years'].map(key=>[key,b[key]??null]));
  text.unshift('שדות העסק, התקופות והמקורות השמורים בכרטיס:\n'+JSON.stringify(facts));
  if(b.pre_research)text.push('חקר מקדים; פרטים המסומנים לא מאומת או לבדיקה אינם עובדות:\n'+b.pre_research);
  if(b.anon_summary)text.push('תקציר אנונימי קיים:\n'+b.anon_summary);
  if(b.public_listing_marketing_text)text.push('מלל שיווקי קיים:\n'+b.public_listing_marketing_text);
  return {group,sourceHash,text,sourceErrors,documents:[...documents.values()]};
}

async function extract(db:any,collected:any,auth:string){
  const omitted=[...collected.sourceErrors];const blocks:any[]=[];
  // Split long transcripts rather than silently dropping earlier conversations.
  for(const source of collected.text)for(let i=0;i<source.length;i+=18000)blocks.push({type:'text',text:source.slice(i,i+18000)});
  for(const f of collected.documents){
    if(f.extracted_data){blocks.push({type:'text',text:'מקור '+f.name+'\n'+JSON.stringify(f.extracted_data)});continue;}
    const type=String(f.file_type||'');const path=String(f.storage_path);
    if(/image\//.test(type)||/\.(png|jpe?g|webp)$/i.test(path)){omitted.push(f.name+' (תמונה, לא מקור למספרים)');continue;}
    if(!/pdf|text|json|csv/.test(type)&&!/\.(pdf|txt|md|json|csv)$/i.test(path)){omitted.push(f.name+' (פורמט שלא נקרא אוטומטית)');continue;}
    if(Number(f.file_size)>8_000_000){omitted.push(f.name+' (קובץ גדול מדי לקריאה אוטומטית)');continue;}
    try{
      const {data,error}=f.drive_business?
        {data:await (await driveRead(f.drive_business,auth,f.id)).blob(),error:null}:
        await db.storage.from('business-files').download(path);
      if(error||!data)throw error;
      if(f.drive_business&&await data.slice(0,5).text()!=='%PDF-')throw Error('drive PDF');
      if(data.size>8_000_000)throw Error('large');
      if(/pdf/i.test(type)||/\.pdf$/i.test(path)){
        const bytes=new Uint8Array(await data.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
        blocks.push({type:'text',text:'שם המקור: '+f.name});blocks.push({type:'document',source:{type:'base64',media_type:'application/pdf',data:btoa(str)}});
      }else blocks.push({type:'text',text:'מקור '+f.name+'\n'+await data.text()});
    }catch(_){omitted.push(f.name+' (הקריאה נכשלה)');}
  }
  const batches:any[][]=[];let batch:any[]=[],size=0,pdfs=0;
  for(const block of blocks){const n=JSON.stringify(block).length;if(size+n>14_000_000||pdfs>=3||batch.filter(x=>x.type==='text').reduce((sum,x)=>sum+x.text.length,0)>65000){batches.push(batch);batch=[];size=0;pdfs=0;}batch.push(block);size+=n;if(block.type==='document')pdfs++;}
  if(batch.length)batches.push(batch);
  if(batches.length>16)throw Error('יש יותר מדי חומר לקריאה בפעולה אחת. יש לצרף דוח נתונים מסכם; לא נשמר תקציר חלקי.');
  const parts=[];
  for(const content of batches){
    const response=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'x-api-key':apiKey,'anthropic-version':'2023-06-01','Content-Type':'application/json'},body:JSON.stringify({model:'claude-sonnet-5',max_tokens:4500,system:EXTRACTION_SYSTEM,tools:[EXTRACTION_TOOL],tool_choice:{type:'tool',name:'extract_business_brief'},messages:[{role:'user',content}]})});
    if(!response.ok)throw Error('לא ניתן היה לקרוא את המקורות באמצעות AI. לא שונה מידע בכרטיס.');
    const result=await response.json();if(result.stop_reason==='max_tokens')throw Error('התגובה נחתכה; לא נשמר תקציר חלקי.');
    const output=result.content?.find((item:any)=>item.type==='tool_use')?.input;if(!output)throw Error('התקבל מבנה תשובה לא תקין');parts.push(output);
  }
  const combined=combineExtractions(parts);
  return {...combined,card_evidence:cardEvidence(parts,combined,collected.text,omitted),omitted_sources:omitted,source_count:collected.text.length+collected.documents.length};
}

Deno.serve(async(req:Request)=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers});
  if(req.method!=='POST')return json({error:'method'},405);
  try{
    const auth=req.headers.get('Authorization')||'';
    const {data,error}=await service.auth.getUser(auth.replace(/^Bearer\s+/i,''));if(error||!data.user)return json({error:'נדרשת כניסה למערכת'},401);
    const body=await req.json();const id=String(body.business_id||'');if(!/^[0-9a-f-]{36}$/i.test(id))return json({error:'מזהה עסק לא תקין'},400);
    const {data:profile}=await service.from('profiles').select('role,status').eq('id',data.user.id).maybeSingle();
    const access=await service.rpc('has_full_business_access',{biz_id:id,uid:data.user.id});
    if(profile?.status!=='active'||access.error||access.data!==true)return json({error:'אין הרשאה למידע הפנימי של העסק'},403);
    // Every source and storage read also runs through the caller's existing RLS.
    const db=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')||'',{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
    const {data:b,error:be}=await db.from('businesses').select('*').eq('id',id).single();if(be||!b)return json({error:'העסק לא נמצא'},404);
    const collected=await collect(db,b,auth);
    const {data:cache}=await service.from('business_card_briefs').select('*').eq('business_id',id).maybeSingle();
    const stale=!cache||cache.stale===true||(!collected.sourceErrors.includes('תיק המכירה בדרייב')&&cache.source_hash!==collected.sourceHash);
    if(body.action==='generate'){
      if(collected.sourceErrors.includes('תיק המכירה בדרייב')&&cache)return json({error:'אין גישה לדרייב כרגע. התקציר הקודם נשמר.'},503);
      if(!apiKey)return json({error:'חיבור AI אינו מוגדר'},503);
      const result=await extract(db,collected,auth);
      // A changed price, new note or document during generation cannot be stamped current.
      const {data:latest}=await db.from('businesses').select('*').eq('id',id).single();
      const check=latest?await collect(db,latest,auth):null;
      if(!check||check.sourceHash!==collected.sourceHash)return json({error:'נתוני העסק השתנו במהלך הקריאה. יש לרענן ולנסות שוב.'},409);
      const saved=await service.from('business_card_briefs').upsert({business_id:id,source_hash:collected.sourceHash,data:result,stale:false,generated_at:new Date().toISOString(),generated_by:data.user.id});
      if(saved.error)throw saved.error;
      return json({data:result,stale:false,source_hash:collected.sourceHash,generated_at:new Date().toISOString()});
    }
    const {data:pending}=await db.from('business_content_changes').select('id,changed_fields,channels,created_at').eq('business_id',id).eq('status','pending').order('created_at',{ascending:false}).limit(10);
    return json({data:cache?.data||null,stale,generated_at:cache?.generated_at||null,source_hash:collected.sourceHash,pending_changes:pending||[],conversations:{notes:collected.group.notes,meetings:collected.group.meetings,calls:collected.group.calls,leadNotes:collected.group.leadNotes,sellerRows:collected.group.sellerRows},source_errors:collected.sourceErrors});
  }catch(e){console.error('business-card-brief request failed');return json({error:e instanceof Error?e.message:'קריאת תקציר העסק נכשלה'},500);}
});
