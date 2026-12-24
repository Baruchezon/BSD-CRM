/* Per-user tracking display only. No writes to business, lead, task, calendar or NEXUS records. */
(function(root){
'use strict';
const table='bsd_followup_visibility';
const signature=values=>JSON.stringify(values.map(v=>v??null));
function isHidden(prefs,id,sig){return prefs.get(id)===sig}
function create(db,owner){
 let prefs=new Map();
 async function load(){
  const out=new Map();
  for(let offset=0;offset<25000;offset+=500){
   const {data,error}=await db.from(table).select('record_key,signature').eq('owner_id',owner).eq('hidden',true).order('record_key').range(offset,offset+499);
   if(error||!Array.isArray(data))throw Error('לא ניתן לטעון את העדפות המעקב');
   for(const r of data)out.set(r.record_key,r.signature);
   if(data.length<500){prefs=out;return;}
  }
  throw Error('רשימת העדפות המעקב אינה מלאה');
 }
 async function set(id,sig,hidden){
  const {data,error}=await db.from(table).upsert({owner_id:owner,record_key:id,signature:sig,hidden,updated_at:new Date().toISOString()},{onConflict:'owner_id,record_key'}).select('record_key,signature,hidden').single();
  if(error||data?.record_key!==id||data?.signature!==sig||data?.hidden!==hidden)throw Error('שמירת התצוגה לא אומתה');
  if(hidden)prefs.set(id,sig);else prefs.delete(id);
 }
 async function reconcile(entries,prefixes){
  const actual=new Map(entries);
  // A changed or no-longer-present item becomes visible permanently, not just until its status returns.
  for(const [id,previous] of [...prefs]){
   if(!prefixes.some(p=>id.startsWith(p))||actual.get(id)===previous)continue;
   const {error}=await db.from(table).update({hidden:false,updated_at:new Date().toISOString()}).eq('owner_id',owner).eq('record_key',id).eq('hidden',true).eq('signature',previous);
   if(error)throw Error('לא ניתן לאמת החזרה אוטומטית למעקב');
   if(prefs.get(id)===previous)prefs.delete(id);
  }
 }
 return {load,set,reconcile,hidden:(id,sig)=>isHidden(prefs,id,sig)};
}
const api={create,signature,isHidden};
if(typeof module==='object'&&module.exports)module.exports=api;else root.BSDFollowupVisibility=api;
})(typeof window==='object'?window:null);
