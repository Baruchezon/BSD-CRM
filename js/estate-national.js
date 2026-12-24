(function(root){
'use strict';
const clean=v=>String(v??'').trim().replace(/\s+/g,' ');
const norm=v=>clean(v).replace(/[^\p{L}\d]/gu,'').replace(/יי/g,'י');
const city=v=>norm(v).replace(/^תלאביב(?:יפו)?$/,'תלאביביפו');
const number=v=>/^[1-9]\d{0,7}$/.test(v);
const addressKey=p=>['market','city','street','house','block','parcel'].map(k=>clean(p[k])).join('|');
const bag=v=>clean(v).replace(/^רחוב\s+/,'').split(/\s+/).map(norm).filter(Boolean).sort().join('|');
const addressMatches=(p,a)=>bag(p.street)===bag(a.street)&&norm(String(a.house??'')+(a.suffix||''))===norm(p.house);
async function read(url){
 const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('lookup');
 const t=await r.text();if(t.length>3000000)throw Error('size');return JSON.parse(t);
}
async function resolve(p,load=read){
 const street=clean(p.street).replace(/^רחוב\s+/,''),house=clean(p.house).replace(/\s+/g,''),town=clean(p.city);
 if(p.market!=='IL'||!street||!town||!/^\d{1,5}[א-ת]?$/.test(house))return null;
 const url='https://www.over.org.il/api/nadlan/address?'+new URLSearchParams({city:town,street,number:house,geometry:false});
 const data=await load(url);
 if(!Array.isArray(data.data)||data.count!==data.data.length||!data.processed||data.query?.mode!=='address')return null;
 const rows=data.data.filter(x=>{
  const i=x.identity;
  return i&&city(i.settlement?.name)===city(town)&&number(i.gush)&&number(i.helka)&&i.gush_suffix===0&&
   x.parcel_key===[i.gush,0,i.helka].join('-')&&i.addresses?.some(a=>addressMatches(p,a));
 });
 if(rows.length!==1)return rows.length?{state:'ambiguous'}:null;
 const i=rows[0].identity;
 const cad={block:i.gush,parcel:i.helka,city:town};
 if(p.block&&+p.block!==cad.block||p.parcel&&+p.parcel!==cad.parcel)return {state:'conflict'};
 return {state:'review',cad,url,source:'מרשם כתובות · גרסאות לעם'};
}
// These portals require interactive authentication. Never count opening one as a completed inspection.
const manual=new Map(Object.entries({'שוהם':'shm','שהם':'shm','יואב':'yov','תמר':'tamar','דרום השרון':'drs','מיתר':'mtr','נגב מערבי':'ngm','ראש העין':'rin','נתיבות':'netivot','אזור':'azr','לוד':'lod','שער שומרון':'shs','נס ציונה':'nes','קרית אונו':'ono','עמק חפר':'emh','ערבה תיכונה':'arava','כרמיאל':'crm','נוף הגליל':'nzr','נגב מזרחי':'nmz','חולון':'hln','בית אריה עופרים':'bry','רמלה':'rml','גליל עליון':'gel','קריות':'krt'}).map(([k,v])=>[city(k),v]));
function portals(p,geo){
 const areas=geo?.crossCheck?.districts||[];
 const id=manual.get(city(p.city))||(areas.length===1&&manual.get(city(areas[0])));
 if(!id)return [];
 const base='https://'+id+'.bartech-net.co.il/';
 return [['תיקי בניין','SearchBuildingArchive'],['תוכניות','SearchCityPlan'],['בקשות להיתר','SearchPermitApplication']].filter(([,part])=>part==='SearchCityPlan'||(part==='SearchPermitApplication'?id!=='gel':['krt','bry','hln','arava','ono','nes','rin','drs'].includes(id))).map(([title,part])=>({title,url:base+part}));
}
const planId=v=>clean(v).match(/^https:\/\/mavat\.iplan\.gov\.il\/SV4\/\d+\/(\d+)\//i)?.[1];
function matchProjects(official,geo){
 const raw=official?.renewal,records=raw?.records||[];
 const plans=[...(geo?.entries||[]),...(geo?.crossCheck?.plans||[])];
 const matched=records.filter(r=>plans.some(v=>{
  const id=planId(r.planUrl),other=planId(v.url);
  if(id&&other)return id===other;
  const n=clean(r.MisparTochnit).replace(/\s/g,'');
  return n.length>=5&&n===clean(v.number).replace(/\s/g,'');
 }));
 if(raw)official.renewal={source:raw.source,checked:raw.checked??records.length,records:matched};
 return matched;
}
function validVersion(v,p,rev){
 if(!v||v.fragment||['queued','incomplete','fragment','segmented'].includes(v.state))return false;
 if(v.addressKey)return addressKey(p)===v.addressKey;
 return v.revision===rev;
}
function same(a,b){
 const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
 return JSON.stringify(canon(a))===JSON.stringify(canon(b));
}
// Postgres enforces a 500 KB limit per payload. Commit the index last so that
// interrupted writes never appear in the card as completed research.
async function persist(snapshot,save){
 const text=JSON.stringify(snapshot),data=JSON.parse(text);
 const write=async payload=>{
  const saved=await save(payload);
  if(!saved?.id||!same(payload,saved.payload))throw Error('save');
  return saved;
 };
 if(new Blob([text]).size<425000)return write(data);
 const ids=[];
 let pos=0;
 while(pos<text.length){
  let end=Math.min(pos+75000,text.length);
  if(end<text.length&&/[\uD800-\uDBFF]/.test(text[end-1]))end--;
  ids.push((await write({revision:-1,state:'fragment',fragment:text.slice(pos,end)})).id);pos=end;
 }
 return write({state:'segmented',parts:ids,revision:data.revision,date:data.date,addressKey:data.addressKey,recheck:data.recheck});
}
function restore(records){
 const fragments=new Map(records.filter(r=>r.kind==='research'&&r.payload?.state==='fragment').map(r=>[r.id,r]));
 return records.filter(r=>!fragments.has(r.id)).map(r=>{
  const q=r.payload;if(r.kind!=='research'||q?.state!=='segmented')return r;
  try{
   const full=JSON.parse(q.parts.map(id=>{const item=fragments.get(id);if(!item||item.asset_id!==r.asset_id)throw Error();return item.payload.fragment}).join(''));
   if(full.revision!==q.revision||full.addressKey!==q.addressKey)throw Error();
   return {...r,payload:full};
  }catch{return {...r,payload:{...q,state:'incomplete'}}}
 });
}
const api={persist,restore,resolve,portals,addressKey,validVersion,matchProjects,same,addressMatches};
if(typeof module!=='undefined')module.exports=api;else root.EstateNation=api;
})(globalThis);
