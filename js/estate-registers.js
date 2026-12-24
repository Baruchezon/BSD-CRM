// Read public parcel records only. No CRM identifiers, tokens, documents or contacts are sent.
(function(root){
'use strict';
const base='https://www.over.org.il/api/';
const clean=v=>String(v??'').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,100);
const norm=v=>clean(v).replace(/^רחוב\s+/,'').replace(/[^\p{L}\d]/gu,'').replace(/יי/g,'י');
const cityKey=v=>norm(v).replace(/^תלאביב(?:יפו)?$/,'תלאביביפו');
const num=v=>/^\d{1,8}$/.test(v)&&Number(v)>0;
const validDate=v=>/^\d{4}-\d\d-\d\d$/.test(v)&&Date.parse(v)<=Date.now()&&new Date(v).toISOString().slice(0,10)===v;
const fields=f=>Object.fromEntries(f.fields.map(x=>[x.key,clean(x.value)]));
const labels={planning_area:'מינהל התכנון · ועדה מקומית',mavat_plans:'מבא״ת · תוכניות במפה',taba_plots:'רמ״י · מגרשי תב״ע',cadastre_processes:'מפ״י · הליכי רישום',reg_c3432698:'משרד המשפטים · סוגי בעלות',urban_renewal:'התחדשות עירונית',preservation:'שימור',antiquities:'עתיקות',rmi_tender_lots:'רמ״י · מכרזי קרקע',reg_76f0e069:'עיריית ירושלים · רישוי ובנייה'};
const source='https://www.over.org.il/versions/fd06f5ae-8a4f-4120-b275-8a514ad23499';
async function browserRead(url){
 const r=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
 if(!r.ok||Number(r.headers.get('Content-Length'))>2500000)throw Error('status');
 const t=await r.text();if(t.length>2500000)throw Error('size');return t;
}
async function lookup(p,picks,read=browserRead,preview){
 const out={at:new Date().toISOString(),notes:[],issues:[],checks:[],plans:[],history:[],nearby:[],mapParcel:[],mapNearby:[]};
 const add=s=>out.notes.push(s);
 const request=async path=>JSON.parse(await read(base+path));
 const selected=(...ids)=>ids.some(i=>picks.includes(i));
 const block=Number(p.block),parcel=Number(p.parcel),path='nadlan/parcel/'+block+'/'+parcel;
 if(!num(p.block)||!num(p.parcel)||p.market&&p.market!=='IL')throw Error('identity');
 const result=await request(path),item=result.data?.[0],identity=item?.identity,city=clean(identity?.settlement?.name);
 if(result.count!==1||result.data.length!==1||identity?.gush!==block||identity?.helka!==parcel||!city||
    (p.city&&cityKey(p.city)!==cityKey(city))||!Number.isInteger(identity.gush_suffix)||identity.gush_suffix<0||
    item.parcel_key!==[block,identity.gush_suffix,parcel].join('-'))throw Error('mismatch');
 const stated=item.sources?.parcels?.fields,gaz=item.sources?.gazetteer?.fields;
 out.key=item.parcel_key;out.city=city;out.parcelUrl=base+path;
 add([city,'גוש '+block,'חלקה '+parcel,+stated?.legal_area>0?'שטח רשום '+stated.legal_area+' מ״ר':'',clean(stated?.status)].filter(Boolean).join(' · '));
 if(selected(0,1,2,3,4,5)){
  const addresses=identity.addresses||[];
  const exact=identity.gush_suffix===0&&addresses.length===1&&p.street&&p.house&&
    (root.EstateNation?root.EstateNation.addressMatches(p,addresses[0]):norm(addresses[0].street)===norm(p.street)&&norm(String(addresses[0].house??'')+(addresses[0].suffix||''))===norm(p.house))&&
    (!gaz?.street_name_src||norm(gaz.street_name_src)===norm(p.street));
  const finding=(value,source)=>({value:String(value),source:'גרסאות לעם · '+source,url:out.parcelUrl,confirmed:false});
  out.findings={};
  if(+stated?.legal_area>0)out.findings.plot=finding(stated.legal_area,'רישום חלקה');
  if(exact){
   if(num(gaz?.n_dwellings))out.findings.old=finding(gaz.n_dwellings,'גזטיר נכסים בחלקה');
   if(+gaz?.building_year_min>=1800&&+gaz.building_year_min<=new Date().getFullYear()&&gaz.building_year_min===gaz.building_year_max)out.findings.year=finding(gaz.building_year_min,'גזטיר נכסים');
   if(num(gaz?.floors_max))out.findings.floorMax=finding(gaz.floors_max,'גזטיר נכסים');
   if(num(addresses[0].zip7))out.findings.postcode=finding(addresses[0].zip7,'מרשם כתובות');
  }
  const names=(identity.addresses||[]).slice(0,8).map(a=>[clean(a.street),clean(a.house)+clean(a.suffix)].join(' '));
  if(names.length)add('כתובות משויכות במפה · '+names.join(' · '));
  if(+gaz?.n_dwellings>0)add('גזטיר הנכסים · '+gaz.n_dwellings+' יחידות מגורים'+(+gaz.building_year_min>0?' · שנת בנייה מוקדמת '+gaz.building_year_min:'')+' · נדרש אימות בהיתר');
 }
 if(preview)preview(out);
 const work=[];
 function task(label,path,fn){
  work.push(async()=>{
   try{
    const data=await request(path);
    const count=fn(data);
    out.checks.push({label,url:base+path,count});
   }catch{out.issues.push(label)}
  });
 }
 if(selected(6)){
  if(identity.gush_suffix!==0)out.issues.push('אין התאמה ייחודית לעסקאות לפי תת גוש');
  else{
   task('עדכון מאגר העסקאות','deals/stats',x=>{
    if(!validDate(x.last_deal)||!validDate(x.scraped_at?.slice(0,10))||x.dataset_id!==source.split('/').pop())throw Error();
    out.last=x.last_deal;out.snapshot=x.scraped_at.slice(0,10);return null;
   });
   const same=v=>cityKey(v.settlement)===cityKey(city)&&(!v.settlement_code||!identity.settlement.code||+v.settlement_code===+identity.settlement.code);
   function sales(x,own,street){
    if(!Array.isArray(x.data)||x.count!==x.data.length||!Number.isInteger(x.total)||x.total<x.count||x.offset!==0)throw Error();
    if(own?(x.query.gush!==block||x.query.helka!==parcel):
      (cityKey(x.query.settlement)!==cityKey(city)||(street?norm(x.query.street)!==norm(street):x.query.gush!==block)))throw Error();
    const list=[],seen=new Set();
    for(const v of x.data){
     if(!same(v)||!validDate(v.date)||!(Number.isFinite(v.amount)&&v.amount>0&&v.amount<1e12))continue;
     const g=own?block:+v.gush,h=own?parcel:+v.helka;
     if(!num(g)||!num(h)||!own&&((g===block&&h===parcel)||(!street&&g!==block)))continue;
     if(own&&((v.gush!=null&&+v.gush!==block)||(v.helka!=null&&+v.helka!==parcel)))continue;
     const addresses=own?[]:(v.addresses||[]).map(clean);
     const addr=street?addresses.find(a=>norm(a.replace(/\s+\d+.*$/,''))===norm(street)):addresses[0];
     if(street&&!addr)continue;
     const share=+v.portion_fraction>0&&+v.portion_fraction<=1?+v.portion_fraction:null;
     const row={date:v.date,amount:v.amount,area:+v.area_sqm>0&&+v.area_sqm<1e6?+v.area_sqm:null,
       nature:clean(v.nature),id:[g,h,clean(v.sub_parcel)].filter(Boolean).join('/'),address:addr||'',share};
     const key=JSON.stringify(row);if(seen.has(key))continue;
     seen.add(key);list.push(row);
    }
    if(x.total>x.count||x.total_capped||list.length>25)out.truncated=true;
    if(x.count>list.length)out.filtered=true;
    if(own)out.history=list.slice(0,25);else out.nearby=list.slice(0,25);
    return list.length;
   }
   task('רשות המסים · החלקה','deals/parcel/'+block+'/'+parcel,x=>sales(x,true));
   const street=clean(p.street).replace(/^רחוב\s+/,'');
   out.scope=street?'רחוב '+street:'גוש '+block;
   const key=street?'street='+encodeURIComponent(street):'gush='+block;
   const nearbyQuery='settlement='+encodeURIComponent(city)+'&'+key+'&limit=25';
   task('רשות המסים · '+out.scope,'deals/search?'+nearbyQuery,x=>sales(x,false,street));
   task('עדכון שכבת העסקאות של גובמאפ','deals/govmap/stats',x=>{
    if(!validDate(x.last_deal)||!validDate(x.loaded_at?.slice(0,10))||x.dataset_id!=='4174aac2-c8b2-443e-9425-3773ce47c8da')throw Error();
    out.mapLast=x.last_deal;out.mapSnapshot=x.loaded_at.slice(0,10);return null;
   });
   function mapSales(x,own){
    if(!Array.isArray(x.data)||x.count!==x.data.length||!Number.isInteger(x.total)||x.total<x.count||x.offset!==0)throw Error();
    if(own?(x.query.gush!==block||x.query.helka!==parcel):
     (cityKey(x.query.settlement)!==cityKey(city)||(street?norm(x.query.street)!==norm(street):x.query.gush!==block)))throw Error();
    const list=new Map();
    for(const v of x.data){
     if(!same(v)||!validDate(v.deal_date)||!num(v.gush)||!num(v.parcel)||!(Number.isFinite(v.deal_amount)&&v.deal_amount>0&&v.deal_amount<1e12))continue;
     if(own!==(+v.gush===block&&+v.parcel===parcel)||!own&&(street?norm(v.street)!==norm(street):+v.gush!==block))continue;
     if(!Number.isSafeInteger(v.deal_id)||v.deal_id<1)continue;
     list.set(v.deal_id,{date:v.deal_date,amount:v.deal_amount,area:+v.asset_area>0&&+v.asset_area<1e6?+v.asset_area:null,
       nature:clean(v.deal_nature),id:[v.gush,v.parcel,clean(v.sub_parcel)].filter(Boolean).join('/'),address:[clean(v.street),clean(v.house_num)].join(' '),mapId:v.deal_id});
    }
    if(x.total>x.count||x.total_capped)out.truncated=true;
    if(x.count>list.size)out.filtered=true;
    if(own)out.mapParcel=[...list.values()];else out.mapNearby=[...list.values()];
    return list.size;
   }
   task('גובמאפ · החלקה','deals/govmap/search?gush='+block+'&helka='+parcel+'&limit=25',x=>mapSales(x,true));
   task('גובמאפ · '+out.scope,'deals/govmap/search?'+nearbyQuery,x=>mapSales(x,false));
  }
 }
 function layer(id,keys=[]){
  task(labels[id],path+'/layer/'+id,x=>{
   if(x.available!==true||x.parcel_key!==item.parcel_key||x.cube?.id!==id||!Array.isArray(x.features)||x.count!==x.features.length)throw Error();
   const rows=x.features.slice(0,50).map(fields);
   if(x.count>rows.length)out.truncated=true;
   if(id==='urban_renewal'){
    out.complexes=rows.map(r=>Object.entries(r).filter(([k,v])=>v&&/שם מתחם|מספר מתחם|סטטוס|שם המתחם|מספר תכנית|הכרזה|שם תכנית|mispar|shem|project|status|mit[hc]/i.test(k)).slice(0,12).map(([k,v])=>k+' · '+v));
    out.complexSource=base+path+'/layer/'+id;
   }else if(id==='planning_area'){
    out.districts=[...new Set(rows.map(v=>v.mt_heb).filter(Boolean))];
   }else if(id==='reg_76f0e069'){
    out.jerusalem=[];
    for(const v of x.features.slice(0,50)){
     const r=Object.fromEntries(v.fields.map(z=>[z.key,String(z.value??'').trim().slice(0,350)]));
     if(+r['גוש']!==block||+r['מחלקה']>parcel||+(r['עד חלקה']||r['מחלקה'])<parcel||
       norm(r['רחוב'])!==norm(p.street)||!p.house||norm(r['מספר בית'])!==norm(p.house))continue;
     const url=r['קישור לתיק'];
     if(!url.startsWith('https://ykpubdata.jerusalem.muni.il/#/Details?'))continue;
     out.jerusalem.push({request:r['מספר תיק'],status:r['סטטוס'],kind:r['סוג בקשה'],description:r['מהות הבקשה'],date:r['תאריך סטטוס'],url});
    }
    if(out.jerusalem.length===1)out.findings.request={value:out.jerusalem[0].request,source:'רישוי ירושלים · גרסאות לעם',confirmed:false,url:out.jerusalem[0].url};
   }
   if(id==='mavat_plans'){
    out.plans=rows.filter(v=>v.pl_number).map(v=>({number:v.pl_number,name:v.pl_name,status:v.internet_short_status,updated:v.last_update_date,
     url:/^https:\/\/mavat\.iplan\.gov\.il\/SV4\/[\d/]+$/.test(v.pl_url)?v.pl_url:''}));
   }else if(id==='reg_c3432698'){
    if(rows.some(v=>+v['גוש']!==block||+v['חלקה']!==parcel||!v['סוג בעלות']))throw Error();
    if(rows.length)add('סוגי בעלות לפי תת חלקה · '+rows.map(v=>(v['תת חלקה']||'ללא מספר')+' '+v['סוג בעלות']).join(' · '));
    add('לבדיקת בעלים, שעבודים והערות דרוש נסח עדכני.');
   }else if(keys.length){
    const details=rows.slice(0,8).map(v=>keys.map(k=>v[k]).filter(Boolean).join(' · ')).filter(Boolean);
    if(details.length)add(labels[id]+' · '+details.join(' | '));
   }
   return x.count;
  });
 }
 if(selected(0,1,2,3,4,7))layer('planning_area',['mt_heb','codemt']);
 if(selected(0,1)){layer('taba_plots',['tochnit','migrash','kvuz_trg']);layer('mavat_plans')}
 if(selected(1,5))layer('cadastre_processes',['processname','processtypedesc','statusdesc']);
 if(selected(5))layer('reg_c3432698');
 if(selected(7))for(const id of ['preservation','antiquities','urban_renewal','rmi_tender_lots'])layer(id);
 if(selected(2,3,4)&&city==='ירושלים')layer('reg_76f0e069');
 async function run(){while(work.length)await work.shift()()}
 await Promise.all(Array.from({length:5},run));
 if(selected(6)){
  add('עסקאות רשות המסים דרך גרסאות לעם · '+(out.snapshot?'עותק מיום '+out.snapshot+' · עסקה אחרונה במאגר '+out.last:'מועד העדכון לא אומת')+' · אין אימות ישיר בזמן אמת');
  if(out.mapParcel.length||out.mapNearby.length){
   add('גובמאפ דרך גרסאות לעם · '+(out.mapSnapshot?'מועד טעינה '+out.mapSnapshot+' · עסקה אחרונה במאגר '+out.mapLast:'מועד עדכון לא אומת')+' · המקורות עשויים לחפוף. אין לסכם אותם יחד.');
   for(const row of out.mapParcel){
    const id=v=>v.id.split('/').map(Number).join('/');
    const matches=out.history.filter(v=>v.date===row.date&&id(v)===id(row)&&v.area&&v.area===row.area);
    if(matches.length===1&&matches[0].amount!==row.amount){
     row.check=true;
     add('פער לבדיקה בחלקה ביום '+row.date+' · בגובמאפ '+row.amount.toLocaleString('he-IL')+' ₪ · ברשות המסים '+matches[0].amount.toLocaleString('he-IL')+' ₪'+(matches[0].share?' לחלק של '+(100*matches[0].share).toFixed(2)+'%':'')+' · אין לאחד את הסכומים.');
    }
   }
  }
  if(out.history.length||out.nearby.length)add('רשומות שהוצגו בחלקה '+out.history.length+' · בסביבה '+out.nearby.length+' · המחיר מתייחס לחלק שנמכר. אין להשתמש אוטומטית כעסקאות השוואה.');
 }
 return out;
}
const api={lookup,source};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.EstateRegisters=api;
})(globalThis);
