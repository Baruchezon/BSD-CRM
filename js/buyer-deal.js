/* One anonymous offer per action. No private business text or old sale files
   are used as substitutes. CRM access stays under the signed-in user's RLS. */
(function(root){
'use strict';
const sb=()=>root.supabaseClient, W=root.BSDWhatsApp, A=root.BSDAnonSend;
const clean=v=>String(v??'').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim();
const flat=v=>clean(v).replace(/\s+/g,' ');
const key=v=>flat(v).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const idOK=v=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const manager=p=>['admin','manager'].includes(p?.role);
function allowed(p){return !!p && p.status==='active' && (manager(p)||p.can_send_presentations===true)}
const invalid='נתוני הקונה או העסק השתנו. יש לפתוח מחדש את חלון השליחה.';
function check(ok,why){if(!ok)throw Error(why)}
function privateText(text,z){
  const t=clean(text),compact=key(t);
  if(/@|https?:|www\.|[a-z0-9-]+\.(?:com|net|org|co\.il|il|io)\b|(?:\+?972|0)(?:[ .()\-]*\d){8,9}\b|(?:ח\.?פ\.?|ת\.?ז\.?)\s*[:#]?\s*\d{7,}/i.test(t))return true;
  if([z.internal_name,z.owner_name,z.address,z.website,z.owner_email,z.owner_phone,z.id_number].some(v=>key(v).length>=3 && compact.includes(key(v))))return true;
  return A.scanAnonText(t,z).some(x=>!x.includes('רווח')&&!x.includes('העיר')&&!x.includes('שם אנונימי ישן'));
}
function selectDoc(result,z){
  check(result?.status==='linked',result?.status==='unlinked'?'תיקיית העסק אינה מקושרת לגוגל דרייב.':'לא נמצא תיק מכירה מקושר לעסק בדרייב.');
  const docs=(result.documents||[]).filter(x=>x.docType==='anonymous');
  check(docs.length===1,docs.length?'נמצאו כמה תקצירים. יש לוודא איזו גרסה עדכנית בדרייב.':'אין תקציר אנונימי בתיק המכירה בגוגל דרייב.');
  const doc=docs[0], name=flat(doc.name).normalize('NFKC').replace(/_/g,' ');
  check(doc.mimeType==='application/pdf'&&/\.pdf$/i.test(name)&&doc.id&&doc.modifiedTime,'נדרש קובץ PDF אנונימי עדכני בתיק המכירה.');
  check(/תקציר\s+אנונימי|פרופיל\s+אנונימי|anonymous\s+(?:profile|summary)/i.test(name)
    && !/חקר|שווי|ניתוח|מלא(?:ה|\s|\.)|פנימי|טיוטה|ישן|full|valuation|draft|market research/i.test(name),'שם הקובץ אינו מזהה תקציר אנונימי בלבד. השליחה נעצרה.');
  const codes=name.match(/BSD[\s-]+(?:B[\s-]+)?\d{4}[\s-]+\d{3,5}/ig)||[];
  const code=flat(z.business_number);
  check(codes.every(c=>c.replace(/\D/g,'')===code.replace(/\D/g,'')),'מספר העסק בקובץ שונה ממספר הכרטיס. השליחה נעצרה.');
  return {id:doc.id,modifiedTime:doc.modifiedTime,name:doc.name,mimeType:doc.mimeType,docType:doc.docType};
}
async function currentDoc(z){
  return selectDoc(await root.BsdDriveDocs.list(z.id,{force:true}),z);
}
async function attachment(z,doc){
  const blob=await root.BsdDriveDocs.anonymousPdf(z.id,doc);
  // Keep original bytes and use a neutral outbound name, even for older Drive files.
  const code=/^BSD-[A-Z]{1,6}-[0-9-]{3,24}$/i.test(z.business_number)?z.business_number:'BSD';
  return new File([blob],code+'.pdf',{type:'application/pdf'});
}
// Use categories and search area, never conversation transcripts or private notes.
function message(b,z){
  const name=flat(b.first_name||b.full_name).split(' ')[0];
  const first=/^[\p{L}'׳״-]{1,23}$/u.test(name)?' '+name:'';
  const safe=s=>s && !/^(אחר|לא צוין|לא ידוע|ללא|כל התחומים|לא רלוונטי|אין|כללי|לא הוגדר)$/.test(s) && s.length<50 && !/[0-9@<>:*]/.test(s) && !/הער|לבדוק|לשלוח|סודי|לקוח|ביקש|שיחה|תקציב|רווח|לא מעונ|לא רוצה|טלפון|הסכם|מתווך|התעניין/.test(s) && !privateText(s,z);
  const groups=[b.requested_categories,b.requested_field].map(raw=>flat(raw).split(/[,;|]/).map(s=>s.replace(/\([^)]*\)/g,'').trim()).filter(safe));
  const wants=[...new Set(groups.find(a=>a.length)||[])].slice(0,2);
  if(!wants.length){
    const raw=flat(b.intake_customer_wants);
    const choices=['אמבולנסים','הסעות','חנות צעצועים','מינימרקט','בית קפה','מסעדה','מאפייה','מסחר מקוון','ייבוא','נגרייה','מוסך','מפעל','מכבסה','מספרה','אחזקת מבנים','ייצור','קמעונאות'];
    if(!/לא |בלי |ללא |למעט |מלבד |סירב/.test(raw))wants.push(...choices.filter(s=>raw.includes(s)).slice(0,2));
  }
  const area=flat(b.requested_area);
  const where=safe(area)&&area.length<=30?(area==='כל הארץ'?' בכל הארץ':' באזור '+area.replace(/^באזור\s+|^אזור\s+/,'')):'';
  const intro=wants.length?'בזמנו ביקשת מאיתנו לבדוק עבורך עסקים בתחום '+wants.join(' או ')+where+'.':where?'בזמנו ביקשת מאיתנו לבדוק עבורך עסקים'+where+'.':'נזכרתי בפנייה שלך אלינו לגבי רכישת עסק.';
  return 'היי'+first+', מה שלומך?\n\n'+intro+'\nחשבתי שעסק שהגיע אלינו יכול לעניין אותך. צירפתי תקציר אנונימי קצר לעיונך.\n\nמה דעתך? אם זה בכיוון, אשמח לשוחח ולתת לך פרטים נוספים.\n\nתודה, אני לרשותך,\nברוך\nBSD';
}
const buyerFields='id,type,full_name,first_name,phone,phone2,requested_field,requested_area,requested_categories,intake_customer_wants,agreement_status,owner_language,whatsapp_opt_in_at,whatsapp_opt_out_at,status,is_archived,created_by,handled_by';
const businessFields='id,business_number,internal_name,owner_name,owner_phone,owner_email,id_number,address,website,city,region,anon_display_name,listing_status,is_archived,crm_stage';
async function one(table,fields,id){
  const r=await sb().from(table).select(fields).eq('id',id).maybeSingle();
  check(!r.error&&r.data?.id===id,'לא ניתן לקרוא את הכרטיס. יש לבדוק הרשאות וזמינות.');
  return r.data;
}
async function buyer(id){
  const {data}=await sb().auth.getSession();
  check(data?.session?.user?.id,'יש להתחבר מחדש למערכת.');
  const [user,b]=await Promise.all([one('profiles','id,role,status,can_send_presentations',data.session.user.id),one('leads',buyerFields,id)]);
  check(allowed(user)&&(manager(user)||[b.created_by,b.handled_by].includes(user.id)),'אין הרשאה לשלוח תקצירים לקונה הזה.');
  check(b.type==='buyer'&&!b.is_archived&&b.status!=='סגור','הכרטיס אינו כרטיס קונה פעיל.');
  check(!b.whatsapp_opt_out_at || Date.parse(b.whatsapp_opt_in_at)>Date.parse(b.whatsapp_opt_out_at),'הקונה ביקש שלא לקבל הודעות בוואטסאפ.');
  check(!b.owner_language||b.owner_language==='he','נדרשת גרסת תקציר מאומתת בשפת הקונה.');
  const phone=W.normalize077(b.phone)||W.normalize077(b.phone2);
  check(phone,'יש לעדכן מספר וואטסאפ תקין בכרטיס הקונה.');
  return {user,b,phone};
}
async function business(id){
  const z=await one('businesses',businessFields,id);
  check(!z.is_archived&&z.listing_status==='active'&&!z.crm_stage,'העסק אינו פעיל במאגר העסקאות.');
  return z;
}
async function list(){
  const a=[];
  for(let start=0;;start+=500){
    const r=await sb().from('businesses').select('id,business_number,internal_name,anon_display_name,field,city')
      .eq('listing_status','active').is('crm_stage',null).or('is_archived.is.null,is_archived.eq.false')
      .order('created_at',{ascending:false}).order('id').range(start,start+499);
    check(!r.error&&r.data,'טעינת העסקים נכשלה.');
    a.push(...r.data);
    if(r.data.length<500)return a;
  }
}
async function previous(b,z){
  const r=await sb().from('anon_distributions').select('id,sent_at,delivery_status').eq('buyer_id',b.id).eq('business_id',z.id).order('sent_at',{ascending:false}).limit(10);
  check(!r.error,'לא ניתן לאמת הפצות קודמות. יש לנסות שוב.');
  return r.data?.find(d=>d.delivery_status!=='failed')||null;
}
async function verify(item,text){
  const [r,z,prev]=await Promise.all([buyer(item.b.id),business(item.z.id),previous(item.b,item.z)]);
  const doc=await currentDoc(z);
  check(JSON.stringify([r.b,r.user.id,r.phone,z,doc,prev?.id])===JSON.stringify([item.b,item.user.id,item.phone,item.z,item.doc,item.prev?.id]),invalid);
  // AI quick offers are strictly anonymous; an agreement is not required for this material.
  if(!item.quickAnonymous)check(r.b.agreement_status&&r.b.agreement_status!=='אין הסכם','לפי הגדרות ההפצה יש לשלוח לקונה הסכם התקשרות תחילה.');
  check(text&&text.length<=1000&&!privateText(text,z),'יש לבדוק את נוסח ההודעה ולוודא שאין בו שמות עסק, פרטי קשר או כתובת.');
  const lang=await sb().rpc('bsd_english_contact',{p_phone:item.phone});
  check(!lang.error&&lang.data===false,'לא ניתן לאמת שהנמען מקבל מסמכים בעברית.');
}
async function register(item,via){
  const {b,z,user,file,doc}=item;
  const internal=await sb().rpc('bsd_is_internal_lead',{p_lead_id:b.id});
  check(!internal.error&&typeof internal.data==='boolean','בדיקת סוג הכרטיס נכשלה.');
  if(internal.data)return 'כרטיס פנימי, לא נרשמה הפצה.';

  const action=await A._recordOne({biz:z,source:'drive',driveId:doc.id,file,waRequests:item.waRequests||[],message:item.outgoing},b,user,via);
  const last=await previous(b,z);
  check(['created','updated'].includes(action)&&last&&last.id!==item.prev?.id,'לא ניתן לאמת רישום הפצה.');
  root.dispatchEvent(new CustomEvent('bsd:buyer-deal-sent',{detail:{buyer:b.id,business:z.id}}));
  return 'השליחה תועדה בהתאמות ובהפצות הקונה.';
}
async function apiStatus(item){
  const record={table:'leads',id:item.b.id};
  const r=await W.call('status',{record,phone:'+'+item.phone,check_phone:true,checked_card_phone:item.phone});
  check(r?.ok&&r.record?.phone===item.phone&&!r.record.corrected,'לא ניתן לאמת את המספר בקו 077.');
  check(!r.record.opted_out&&r.record.language!=='en','אין אפשרות לשלוח תקציר בעברית לנמען זה.');
  check(r.configured&&r.mode==='live'&&W.enabled(),'קו 077 אינו זמין כרגע.');
  if(r.record.window_open)return {type:'open'};
  const reason='אין שיחה פתוחה ביממה האחרונה בקו 077 ואין תבנית זמינה ומאושרת לנמען זה. אפשר לבחור 054 אם הקונה ביקש לקבל את העסקה.';
  check(r.record.channel==='api'&&r.record.marketing_opt_in,reason);
  const templates=await W.call('list_templates',{});
  const t=templates.templates?.find(x=>x.name==='bsd_anon_offer'&&x.header==='DOCUMENT');
  check(t&&t.body,reason);
  const teaser='הזדמנות עסקית שעשויה להתאים לתחומי החיפוש שלך';
  return {type:'template',teaser,preview:t.body.replace('{{1}}',flat(r.record.name).split(' ')[0]||'לקוח').replace('{{2}}',teaser)};
}
async function dispatch(item,text,mode,onStep){
  const target={record:{table:'leads',id:item.b.id},phone:'+'+item.phone,checked_card_phone:item.phone,confirmed_service:true};
  const doc=await W.uploadForSend(target,item.file);
  check(doc?.storage_path&&doc.filename,'העלאת הקובץ נכשלה.');
  const [fresh]=await Promise.all([apiStatus(item),verify(item,text)]);
  check(JSON.stringify(fresh)===JSON.stringify(mode),invalid);
  async function send(action,payload){
    const request=W.uuid();
    if(item.quickAnonymous&&item.user.role==='admin'&&action!=='send_text'){
      const saved=await sb().from('bsd_buyer_followups').insert({id:request,channel:'077',buyer_id:item.b.id,business_ids:[item.z.id],body:item.outgoing||text,contact_kind:'anonymous'}).select('id').single();
      check(!saved.error&&saved.data?.id===request,'לא ניתן להכין תיעוד לפנייה.');
      item.receiptDraft=request;
    }
    onStep(action);
    const result=await W.call(action,{...target,...payload,client_request_id:request},{deferReceipt:true});
    check(result?.ok&&result.id&&!result.simulated&&!result.duplicate&&![result.status,result.message_status].some(s=>['failed','undelivered','rejected','uncertain','refused','canceled'].includes(s)),
      'השליחה לא אושרה. יש לבדוק את השיחה בטרם ניסיון נוסף. '+(result?.error?W.errorText(result.error):''));
    (item.waRequests??=[]).push(request);
    return result;
  }
  if(mode.type==='template')return send('send_template',{template:'bsd_anon_offer',confirmed_marketing:true,values:{business_teaser:mode.teaser},document:doc});
  // WhatsApp via Twilio discards a free-form PDF caption. Send two distinct messages.
  await send('send_text',{text});
  return send('send_document',{document:doc});
}
function button(profile,buyerId,businessId,quick=false){
  if(!allowed(profile)||!idOK(buyerId)||(businessId&&!idOK(businessId)))return '';
  return '<button type="button" class="bsd-deal-btn" data-deal-buyer="'+buyerId+'" data-deal-business="'+(businessId||'')+'"'+(quick?' data-deal-quick="1"':'')+' onclick="event.stopPropagation();BSDBuyerDeal.open(this)"'+(quick?'>שלח בוואטסאפ</button>':'>שלח עסקה</button>');
}
// AI suggestions: fixed business, one entry point and two sender choices.
// 054 opens the exact buyer's chat with a short private PDF link; it never
// claims that a personal WhatsApp message was actually sent.
async function createOfferLink(item){
  const origin=new URL(root.BSD_CONFIG.CONNECTED_DOCUMENTS_API_URL);
  check(origin.protocol==='https:'&&!origin.username&&!origin.password&&!origin.search&&!origin.hash,'החיבור לדרייב אינו תקין.');
  const {data}=await sb().auth.getSession();
  check(data?.session?.access_token,'יש להתחבר מחדש.');
  const r=await fetch(new URL('/api/connect360/businesses/'+item.z.id+'/anonymous-offer-link',origin.origin),{
    method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({buyerId:item.b.id,fileId:item.doc.id,version:item.doc.modifiedTime}),
    cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(60000)
  });
  const j=await r.json().catch(()=>null);
  check(r.ok&&j?.link,'לא ניתן ליצור קישור קצר לתקציר. '+(j?.error||''));
  const link=new URL(j.link);
  check(link.origin===origin.origin&&/^\/a\/[A-Za-z0-9]{16}$/.test(link.pathname)&&!link.search&&!link.hash&&!link.username&&!link.password,'קישור התקציר אינו תקין.');
  return link.href;
}
async function openQuick(btn){
  if(document.querySelector('dialog.bsd-deal[open]'))return;
  const {dealBuyer:bid,dealBusiness:fixed}=btn.dataset;
  if(!idOK(bid)||!idOK(fixed))return;
  const d=document.createElement('dialog');d.className='bsd-deal';d.dir='rtl';d.setAttribute('aria-label','שלח עסקה בוואטסאפ');
  d.innerHTML=`<header><b>שלח בוואטסאפ</b><button type="button" data-x aria-label="סגירה">✕</button></header><main>
  <div data-buyer></div><div data-name></div><div data-status role="status">מכין את התקציר האנונימי מגוגל דרייב…</div>
  <section data-ready hidden><div data-previous hidden></div><div data-doc><b>תקציר אנונימי · PDF</b><span data-file></span></div>
  <label>הודעה לקונה<textarea data-msg rows="7" readonly></textarea></label>
  <div data-warn>בלחיצה על שליחה מאשרים שהקונה ביקש לקבל עסקאות בוואטסאפ. בקו 054 ייפתח קישור קצר לקובץ.</div>
  <div data-actions><a data-personal aria-disabled="true" tabindex="-1" rel="noopener noreferrer">שלח 054</a><button type="button" data-api>שלח 077</button></div>
  <div data-result role="status"></div></section></main>`;
  const q=k=>d.querySelector('[data-'+k+']'),out=q('result'),status=q('status');
  const personal=q('personal');
  let item,busy=false,finished=false,prepared=null,preparing=false,draftPromise=null;
  function syncPersonal(){
    const enabled=!!prepared&&!preparing&&!busy&&!finished;
    personal.setAttribute('aria-disabled',String(!enabled));
    personal.tabIndex=enabled?0:-1;
    if(enabled)personal.setAttribute('href',prepared.href);
    else personal.removeAttribute('href');
  }
  function lock(value){
    busy=value;q('x').disabled=value;q('api').disabled=value||finished;syncPersonal();
  }
  q('x').onclick=()=>d.close();d.oncancel=e=>{if(busy)e.preventDefault()};
  d.onclose=()=>{d.remove();btn.focus()};d.addEventListener('keydown',e=>e.stopPropagation());
  document.body.append(d);d.showModal();
  // Prepare the link before the actual tap: no blank popup, async work or
  // programmatic focus changes between the user's gesture and WhatsApp.
  async function preparePersonal(){
    if(!item||preparing||finished||!d.open)return;
    preparing=true;prepared=null;syncPersonal();out.textContent='מכין קישור קצר לוואטסאפ 054…';
    try{
      const text=q('msg').value;
      await verify(item,text);
      const link=await createOfferLink(item);
      if(!d.open||finished)return;
      const body=text.replace('צירפתי תקציר אנונימי קצר לעיונך.','הנה קישור לתקציר אנונימי קצר לעיונך:')+'\n'+link;
      const {data:auth}=await sb().auth.getSession();
      check(auth?.session?.access_token,'יש להתחבר מחדש.');
      prepared={token:auth.session.access_token,body,href:'https://wa.me/'+item.phone+'?text='+encodeURIComponent(body),at:Date.now()};
      // An actual link opens WhatsApp directly under the user's gesture.
      // On phones use the same tab so the OS may hand off to the installed app;
      // on computers open the chat in a fresh tab without focusing Connect360.
      const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent||'');
      personal.setAttribute('target',mobile?'_self':'_blank');
      out.textContent='';
    }catch(e){if(d.open&&!finished)out.textContent=e?.message||'לא ניתן להכין קישור קצר לוואטסאפ.'}
    finally{preparing=false;syncPersonal()}
  }
  personal.onclick=e=>{
    if(!prepared||preparing||busy||finished){e?.preventDefault();return}
    if(Date.now()-prepared.at>300000){
      e?.preventDefault();void preparePersonal();return;
    }
    // Never wait on tracking before navigation or close/focus the CRM dialog.
    // The browser follows the prepared href by its normal user-click behavior.
    const body=prepared.body;
    out.textContent='יש ללחוץ על שליחה בשיחת הוואטסאפ שתיפתח.';
    if(item.user.role==='admin'&&!draftPromise){
      const id=W.uuid();
      draftPromise=(async()=>{
        // Keep the request alive during a mobile handoff; never delay the actual click.
        const cfg=root.BSD_CONFIG;
        const r=await fetch(new URL('/rest/v1/bsd_buyer_followups',cfg.SUPABASE_URL),{
          method:'POST',keepalive:true,headers:{apikey:cfg.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+prepared.token,'Content-Type':'application/json',Prefer:'return=minimal'},
          body:JSON.stringify({id,channel:'054',buyer_id:bid,business_ids:[fixed],body,contact_kind:'anonymous'})
        });
        check(r.ok,'לא ניתן לשמור טיוטת פנייה.');
      })().catch(()=>{
        draftPromise=null;
        if(d.open&&!finished)out.textContent='פתיחת וואטסאפ אינה תלויה בתיעוד. הטיוטה לא נשמרה.';
      });
    }
  };
  async function send077(){
    if(busy||finished||!item)return;
    let step='';lock(true);out.textContent='מאמת את הקונה ואת קובץ הדרייב…';
    try{
      const text=q('msg').value;
      await verify(item,text);
      const mode=await apiStatus(item);item.outgoing=mode.type==='template'?mode.preview:text;
      if(mode.type==='template'&&!root.confirm('שליחה ב 077 באמצעות התבנית המאושרת:\n\n'+mode.preview+'\n\nלאשר שליחה עם הקובץ?')){out.textContent='השליחה בוטלה.';return}
      out.textContent='שולח את התקציר האנונימי דרך 077…';
      await dispatch(item,text,mode,x=>{step=x});
      finished=true;
      try{
        if(item.receiptDraft){
          const saved=await sb().from('anon_distributions').select('id').eq('id',item.receiptDraft).maybeSingle();
          check(!saved.error,'לא ניתן לבדוק את אישור השליחה.');
          out.textContent=saved.data?'השליחה תועדה בהתאמות, בפורטל ובדוח הפרסום.':'הבקשה התקבלה אצל הספק. הפנייה מתועדת; אישור הספק יעדכן את מצב השליחה אוטומטית.';
          root.dispatchEvent(new CustomEvent('bsd:buyer-deal-sent',{detail:{buyer:bid,business:fixed}}));
        }else out.textContent='הבקשה התקבלה אצל הספק. '+await register(item,'077');
      }
      catch{out.textContent='הבקשה התקבלה אצל הספק, אך התיעוד לא אומת. אין לשלוח שוב לפני בדיקה.'}
    }catch(e){
      if(step){finished=true;out.textContent='לא התקבל אישור שליחה מלא. יש לבדוק את שיחת 077 לפני ניסיון נוסף.';}
      else out.textContent=e?.message||'הפעולה נכשלה.';
    }finally{lock(false)}
  }
  q('api').onclick=send077;
  try{
    const [session,z]=await Promise.all([buyer(bid),business(fixed)]);if(!d.open)return;
    q('buyer').textContent=[session.b.full_name,W.fmtPhone(session.phone)].filter(Boolean).join(' · ');
    q('name').textContent=z.internal_name||z.anon_display_name||z.business_number;
    const [doc,prev]=await Promise.all([currentDoc(z),previous(session.b,z)]);
    const file=await attachment(z,doc);if(!d.open)return;
    item={...session,z,doc,prev,file,quickAnonymous:true};
    q('msg').value=message(item.b,z);q('file').textContent=new Date(doc.modifiedTime).toLocaleDateString('he-IL');
    q('previous').hidden=!prev;
    if(prev)q('previous').textContent='כבר תועדה הפצה לקונה בתאריך '+new Date(prev.sent_at).toLocaleDateString('he-IL')+'.';
    status.textContent='';q('ready').hidden=false;
    await preparePersonal();
  }catch(e){status.textContent=e?.message||'לא ניתן להכין את התקציר.'}
}

async function open(btn){
  if(btn.dataset.dealQuick==='1')return openQuick(btn);
  if(document.querySelector('dialog.bsd-deal[open]'))return;
  const {dealBuyer:bid,dealBusiness:fixed}=btn.dataset;
  if(!idOK(bid)||(fixed&&!idOK(fixed)))return;
  const d=document.createElement('dialog');d.className='bsd-deal';d.dir='rtl';d.setAttribute('aria-label','שלח עסקה בוואטסאפ');
  d.innerHTML=`<header><b>שלח עסקה בוואטסאפ</b><button type="button" data-x aria-label="סגירה">✕</button></header>
  <main>
   <div data-buyer></div>
   <section data-picker hidden><label>בחירת עסק<input type="search" data-search placeholder="חיפוש לפי שם, מספר, תחום או עיר"></label><div data-options></div></section>
   <div data-selected hidden><b data-name></b><button type="button" data-change>החלפת עסק</button></div>
   <div role="status" data-status>טוען את כרטיס הקונה…</div>
   <section data-ready hidden>
    <div data-previous hidden></div>
    <div data-doc><div><b>תקציר אנונימי בלבד · PDF</b><div data-file></div></div><a data-preview target="_blank" rel="noopener noreferrer">צפייה</a></div>
    <label>הודעה אישית לעריכה<textarea maxlength="1000" rows="7" data-msg></textarea></label>
    <label data-approve><input type="checkbox" data-ok>בדקתי את התקציר האנונימי ואת המספר. הקונה ביקש לקבל עסקאות מתאימות בוואטסאפ.</label>
    <div data-warn></div>
    <div data-actions><button type="button" data-api>שליחה דרך 077</button><button type="button" data-personal>שיתוף דרך 054</button></div>
    <section data-manual hidden>
      <div data-how></div>
      <div data-tools><button type="button" data-share>שיתוף הקובץ וההודעה</button><button type="button" data-copy>העתקת ההודעה</button>
      <a data-download>הורדת PDF</a><a data-chat target="_blank" rel="noopener noreferrer">פתיחת השיחה</a></div>
      <button type="button" data-confirm hidden>שלחתי את ההודעה והקובץ בקו 054</button>
    </section>
    <div data-result role="status"></div>
   </section>
  </main>`;
  const q=attr=>d.querySelector('[data-'+attr+']');
  const msg=q('msg'),ready=q('ready'),ok=q('ok'),status=q('status'),out=q('result');
  let session,item,url,rev=0,locked=false,finished=false,reviewedAt=0;
  function error(e){return e?.name==='TimeoutError'?'תם זמן ההמתנה לדרייב. יש לנסות שוב.':e?.message||'הפעולה נכשלה. יש לנסות שוב.'}
  function lock(on){
    locked=on;
    for(const k of ['x','api','personal','change','ok','msg','confirm','share','copy'])q(k).disabled=on;
    if(!on)enable();
  }
  function enable(){
    const disabled=locked||finished||!ok.checked||!msg.value.trim()||!item?.b.agreement_status||item.b.agreement_status==='אין הסכם';
    q('api').disabled=q('personal').disabled=disabled;
  }
  function clear(){
    rev++;if(url)URL.revokeObjectURL(url);url=null;item=null;ready.hidden=true;ok.checked=false;
    q('preview').removeAttribute('href');q('selected').hidden=true;out.textContent='';status.textContent='';
  }
  q('x').onclick=()=>d.close();
  d.oncancel=e=>{if(locked)e.preventDefault()};
  d.onclose=()=>{clear();d.remove();btn.focus()};
  d.addEventListener('keydown',e=>e.stopPropagation());
  document.body.append(d);d.showModal();
  async function select(id){
    clear();const turn=rev;
    q('picker').hidden=true;q('change').hidden=!!fixed;
    q('selected').hidden=false;q('name').textContent='';status.textContent='מחפש את התקציר בתיק המכירה בגוגל דרייב…';
    try{
      const z=await business(id);if(turn!==rev)return;
      q('name').textContent=[z.internal_name||z.anon_display_name,z.business_number].filter(Boolean).join(' · ');
      const [doc,prev]=await Promise.all([currentDoc(z),previous(session.b,z)]);
      if(turn!==rev)return;
      const file=await attachment(z,doc);
      if(turn!==rev||!d.open)return;
      item={...session,z,doc,prev,file};
      url=URL.createObjectURL(file);q('preview').href=url;
      q('file').textContent='תיק מכירה בגוגל דרייב · '+new Date(doc.modifiedTime).toLocaleDateString('he-IL')+' · '+Math.ceil(file.size/1024)+' KB';
      q('previous').hidden=!prev;
      if(prev)q('previous').textContent='כבר תועדה הפצה של העסק לקונה בתאריך '+new Date(prev.sent_at).toLocaleDateString('he-IL')+'. כדאי לבדוק לפני שליחה נוספת.';
      msg.value=message(item.b,z);
      q('warn').textContent=!item.b.agreement_status||item.b.agreement_status==='אין הסכם'?'לפי הגדרות ההפצה, יש לשלוח לקונה הסכם התקשרות לפני העברת תקציר.':'';
      status.textContent='';ready.hidden=false;enable();
    }catch(e){if(turn===rev)status.textContent=error(e)}
  }
  async function save(via){
    finished=true;q('manual').hidden=true;q('actions').hidden=true;q('approve').hidden=true;q('change').hidden=true;
    const note=via==='077'?'ההודעה והקובץ התקבלו אצל הספק. אישור המסירה יופיע במעקב 077. ':'אישרת שההודעה והקובץ נשלחו בוואטסאפ האישי. ';
    out.textContent=note+'מעדכן את הכרטיס…';
    try{out.textContent=note+await register(item,via)}
    catch{out.textContent=note+'לא ניתן לאמת את התיעוד במלואו. יש לבדוק את ההתאמה לפני שליחה נוספת.'}
  }
  function manual(text){
    finished=true;reviewedAt=Date.now();
    q('manual').hidden=false;q('change').hidden=true;q('actions').hidden=true;q('approve').hidden=true;msg.readOnly=true;
    q('chat').href='https://wa.me/'+item.phone+'?text='+encodeURIComponent(text);
    q('download').href=url;q('download').download=item.file.name;
    let native=false;
    try{native=!!navigator.share&&navigator.canShare({files:[item.file],text})}catch{}
    q('share').hidden=!native;
    q('how').textContent=(native?'בחרו בוואטסאפ האישי ובקונה המוצג למעלה. ודאו שגם הטקסט וגם הקובץ מוצגים. ':'')+
      'לצירוף ידני יש להוריד את הקובץ, לפתוח את השיחה ולצרף אותו. ודאו שהחשבון הפעיל הוא 054.';
    function valid(e){
      if(Date.now()-reviewedAt<120000)return true;
      e.preventDefault();out.textContent='חלפו שתי דקות. יש לפתוח מחדש את חלון השליחה כדי לאמת את פרטי הקונה והקובץ.';return false;
    }
    q('share').onclick=async e=>{
      if(locked||!valid(e))return;
      try{lock(true);await navigator.share({files:[item.file],text});q('confirm').hidden=false}
      catch(err){if(err.name!=='AbortError')out.textContent='השיתוף אינו זמין. אפשר להוריד את הקובץ ולצרף אותו ידנית.'}finally{lock(false)}
    };
    q('copy').onclick=async()=>{try{await navigator.clipboard.writeText(text);out.textContent='ההודעה הועתקה.'}catch{msg.select();out.textContent='יש להעתיק את הטקסט המסומן.'}};
    q('download').onclick=valid;
    q('chat').onclick=e=>{if(valid(e))q('confirm').hidden=false};
    q('confirm').onclick=async()=>{
      if(locked||!confirm('לאשר שההודעה והתקציר נשלחו בפועל לקונה המוצג?'))return;
      try{lock(true);await save('054')}finally{lock(false)}
    };
    out.textContent='רק אישור שלך לאחר השליחה ייצור תיעוד בקונקט.';
    q('manual').scrollIntoView({block:'nearest'});
  }
  async function send(via){
    if(!item||locked||finished||!ok.checked||q(via==='077'?'api':'personal').disabled)return;
    const text=msg.value.trim();
    let step='';
    lock(true);out.textContent='מאמת את הקונה ואת גרסת הקובץ…';
    try{
      await verify(item,text);item.outgoing=text;
      if(via==='054'){manual(text);return}
      const mode=await apiStatus(item);if(mode.type==='template')item.outgoing=mode.preview;
      const target='שליחה דרך 077 אל '+item.b.full_name+' ('+W.fmtPhone(item.phone)+')';
      const preview=mode.type==='template'?'השיחה סגורה. יישלח רק הנוסח המאושר שלמטה עם הקובץ האנונימי, בכפוף להסכמה שיווקית.\n\n'+mode.preview:'ההודעה האישית והקובץ האנונימי יישלחו בשתי הודעות עוקבות.\n\n'+text;
      if(!root.confirm(target+'\n'+preview+'\n\nלאשר שליחה?')){out.textContent='השליחה בוטלה.';return}
      out.textContent='מעלה את התקציר האנונימי לקו 077…';
      const receipt=await dispatch(item,text,mode,x=>{step=x});
      await save('077');
      if(W.delivery?.track){
        const track=document.createElement('button');track.type='button';track.textContent='בדיקת מסירת הקובץ';
        track.onclick=()=>W.delivery.track(receipt.id);
        out.append(document.createElement('br'),track);
      }
    }catch(e){
      if(step){
        finished=true;q('actions').hidden=true;q('change').hidden=true;
        out.textContent=(step==='send_document'?'הטקסט התקבל אצל הספק, אך שליחת הקובץ לא אושרה. ':'')+error(e)+' יש לבדוק את שיחת 077 לפני שליחה נוספת.';
      }else out.textContent=error(e);
    }finally{lock(false);if(finished)msg.readOnly=true;if(q('manual').hidden)out.scrollIntoView({block:'nearest'})}
  }
  msg.oninput=()=>{ok.checked=false;enable()};
  ok.onchange=enable;q('api').onclick=()=>send('077');q('personal').onclick=()=>send('054');
  try{
    session=await buyer(bid);
    if(!d.open)return;
    q('buyer').textContent=[session.b.full_name||session.b.first_name,'⁦'+W.fmtPhone(session.phone)+'⁩'].filter(Boolean).join(' · ');
    if(fixed)return await select(fixed);
    const rows=await list();
    if(!d.open)return;
    const search=q('search');
    function filter(){
      const words=flat(search.value).toLowerCase().split(' ');
      const box=q('options');box.replaceChildren();
      for(const z of rows){
        const label=[z.internal_name||z.anon_display_name,z.business_number,z.city].filter(Boolean).join(' · ');
        if(!words.every(w=>flat(label+' '+(z.field||'')).toLowerCase().includes(w)))continue;
        const choice=document.createElement('button');choice.type='button';choice.textContent=label||'עסק ללא שם';choice.onclick=()=>select(z.id);
        box.append(choice);
      }
      if(!box.childElementCount)box.textContent='לא נמצאו עסקים מתאימים';
    }
    function picker(){if(locked||finished)return;clear();q('picker').hidden=false;filter();search.focus()}
    search.oninput=filter;q('change').onclick=picker;picker();
  }catch(e){status.textContent=error(e)}
}
root.BSDBuyerDeal={open,button};
})(window);
