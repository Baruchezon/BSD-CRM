// Weekly follow-up only. Read exact NEXUS BSD open-invoice snapshot; never write a financial record.
(function(root){
'use strict';
const endpoint='https://qwpgxoxgxuyvjfrfshea.supabase.co/functions/v1/nexus-bsd-followup';
const uuid=v=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v||'');
const money=v=>Number(v).toLocaleString('he-IL',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₪';
const date=v=>v?String(v).slice(0,10).split('-').reverse().join('.'):'לא תועד';
function split(rows,prefs,search=''){
 const q=String(search||'').trim().toLowerCase();
 const matches=r=>!q||[r.customer_name,r.contact_name,r.phone,r.document_number].some(v=>String(v||'').toLowerCase().includes(q));
 const visible=rows.filter(r=>!prefs.has(r.id)&&matches(r)),hidden=rows.filter(r=>prefs.has(r.id)&&matches(r));
 return {visible,hidden,visibleSum:Math.round(visible.reduce((a,r)=>a+Math.round(Number(r.remaining)*100),0))/100};
}
function validate(s){
 if(!s||s.source!=='NEXUS BSD'||s.currency!=='ILS'||!Array.isArray(s.rows)||!Number.isFinite(s.total)||!s.checked_at)throw Error('תשובת נקסוס לא תקינה');
 const ids=new Set();
 for(const r of s.rows){
  if(!uuid(r.id)||ids.has(r.id)||r.currency!=='ILS'||!r.document_number||![r.total,r.paid,r.credited,r.remaining].every(x=>typeof x==='number'&&Number.isFinite(x))||r.remaining<=0)throw Error('רשומת חשבונית לא תקינה');
  ids.add(r.id);
 }
 if(Math.round(s.total*100)!==s.rows.reduce((a,r)=>a+Math.round(r.remaining*100),0))throw Error('יתרות נקסוס לא אומתו');
 return s;
}
if(typeof module==='object'&&module.exports)module.exports={split,validate,money};
if(!root?.document)return;
let db,owner,redraw,snapshot=null,prefs=new Set(),error='',loading=false,saving=false,hiddenExpanded=false;
function init(client,profile,render){db=client;owner=profile.id;redraw=render;}
async function readPrefs(){
 let out=[];
 for(let offset=0;offset<10000;offset+=250){
  const {data,error}=await db.from('bsd_followup_invoice_visibility').select('invoice_id,hidden').eq('owner_id',owner).order('invoice_id').range(offset,offset+249);
  if(error||!Array.isArray(data))throw Error('לא ניתן לאמת את התצוגה האישית');
  out.push(...data);if(data.length<250)return new Set(out.filter(r=>r.hidden).map(r=>r.invoice_id));
 }
 throw Error('רשימת תצוגה לא מלאה');
}
async function refresh(){
 if(!db||loading||saving)return;loading=true;redraw?.();
 try{
  const session=await db.auth.getSession();const token=session.data?.session?.access_token;
  if(!token)throw Error('נדרשת התחברות מחדש');
  const response=await Promise.all([
   root.fetch(endpoint,{method:'POST',headers:{authorization:'Bearer '+token,'x-crm-apikey':root.BSD_CONFIG.SUPABASE_PUBLISHABLE_KEY},cache:'no-store',signal:AbortSignal.timeout(20000)}),
   readPrefs()
  ]);
  if(!response[0].ok)throw Error(response[0].status===401||response[0].status===403?'אין הרשאת קריאה לנקסוס':'לא ניתן לקרוא כרגע את נקסוס');
  const result=validate(await response[0].json());
  snapshot=result;prefs=response[1];error='';
 }catch(e){snapshot=null;error=e.message||'לא ניתן לאמת נתונים מול נקסוס';}
 finally{loading=false;redraw?.();}
}
async function setHidden(id,hidden){
 if(saving||loading||!snapshot?.rows.some(r=>r.id===id))return;
 saving=true;redraw?.();
 try{
  const {data,error:err}=await db.from('bsd_followup_invoice_visibility').upsert({owner_id:owner,invoice_id:id,hidden,updated_at:new Date().toISOString()},{onConflict:'owner_id,invoice_id'}).select('invoice_id,hidden').single();
  if(err||data?.invoice_id!==id||data?.hidden!==hidden)throw Error('העדפת התצוגה לא נשמרה');
  if(hidden)prefs.add(id);else prefs.delete(id);
  error='';
 }catch(e){error=e.message||'שמירת התצוגה נכשלה';}
 finally{saving=false;redraw?.();}
}
function node(tag,value,cls){const e=root.document.createElement(tag);if(value!=null)e.textContent=String(value);if(cls)e.className=cls;return e;}
function line(r,showHidden){
 const tr=node('tr'),heading=['לקוח / עסק','מספר חשבונית','תאריך חשבונית','סה״כ כולל מע״מ','שולם','זוכה','יתרת חוב כולל מע״מ','פעולות'];
 const values=[r.customer_name||'שם לקוח לא תועד',r.document_number,date(r.issue_date),money(r.total),money(r.paid),money(r.credited),money(r.remaining)];
 for(let i=0;i<heading.length;i++){
  const td=node('td');td.dataset.label=heading[i];
  if(i===0){td.append(node('div',values[i],'person'));if(r.contact_name&&r.contact_name!==r.customer_name)td.append(node('small',r.contact_name));if(r.phone)td.append(node('small',r.phone));}
  else if(i===6){td.append(node('strong',values[i]));}
  else if(i===7){const actions=node('div',null,'action'),btn=node('button',showHidden?'החזר לדוח':'הסר מהדוח');btn.type='button';btn.disabled=saving||loading;btn.onclick=()=>void setHidden(r.id,!showHidden);actions.append(btn);td.append(actions);}
  else td.textContent=values[i];
  tr.append(td);
 }
 return tr;
}
function rowsTable(rows,hidden=false){
 const scroll=node('div',null,'scroll'),table=node('table',null,'list'),head=node('thead'),tr=node('tr');
 for(const label of ['לקוח / עסק','מספר חשבונית','תאריך חשבונית','סה״כ כולל מע״מ','שולם','זוכה','יתרת חוב כולל מע״מ','פעולות'])tr.append(node('th',label));
 head.append(tr);table.append(head);const body=node('tbody');for(const r of rows)body.append(line(r,hidden));table.append(body);scroll.append(table);return scroll;
}
function render(host,search){
 const box=node('section',null,'panel');box.id='nexusInvoiceFollowup';
 const title=node('h2','עסקים עם חשבוניות פתוחות ויתרת חוב');
 const selection=snapshot?split(snapshot.rows,prefs,search):null;
 title.append(node('span',selection?selection.visible.length:'…','count'));box.append(title);
 if(!snapshot){box.append(node('p',error?'נתוני NEXUS לא אומתו: '+error:'טוען נתוני אמת מתוך NEXUS…',error?'explain error':'explain'));host.append(box);return;}
 const sync=snapshot.last_sync_at?new Date(snapshot.last_sync_at).toLocaleString('he-IL',{timeZone:'Asia/Jerusalem'}):'לא תועד';
 box.append(node('p','מקור: NEXUS BSD · כולל מע״מ · טווח החשבוניות כמו בנקסוס: '+date(snapshot.from)+' עד '+date(snapshot.to)+' · סנכרון Invoice4U: '+sync+(snapshot.sync_status==='ok'?'':' (לא אומת)'),'explain'));
 box.append(node('p','סה״כ יתרת חוב בנקסוס: '+money(snapshot.total)+' · סה״כ בתצוגת המעקב: '+money(selection.visibleSum),'explain'));
 if(error)box.append(node('p',error,'explain error'));
 if(selection.visible.length)box.append(rowsTable(selection.visible));else box.append(node('div','אין חשבוניות פתוחות בתצוגה זו','empty'));
 if(selection.hidden.length){
  const detail=node('details');detail.open=hiddenExpanded;const sum=node('summary',selection.hidden.length+' חשבוניות הוסתרו מהדוח בלבד','explain');detail.append(sum,rowsTable(selection.hidden,true));detail.addEventListener('toggle',()=>{hiddenExpanded=detail.open});box.append(detail);
 }
 host.append(box);
}
root.BSDFollowupInvoices={init,refresh,render};
})(typeof window==='object'?window:null);
