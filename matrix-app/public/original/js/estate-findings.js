(function(root){
'use strict';
const P=typeof module!=='undefined'?require('./matrix-provenance.js'):root.MatrixProvenance;
const tags={block:'גוש',parcel:'חלקה',buildingFile:'תיק בניין',plot:'שטח חלקה רשום במ״ר',old:'דירות קיימות',people:'דיירים קיימים',evacuate:'בניינים לפינוי',buildings:'בניינים בסיום',total:'דירות בסיום',returns:'דירות תמורה',main:'שטח עיקרי במ״ר',service:'שטח שירות במ״ר',
 structure:'סוג מבנה',year:'שנת בנייה',oldFloors:'קומות ברישום המבנה',floorMax:'קומה מרבית בגזטיר',columns:'מבנה על עמודים',neighborhood:'שכונה',postcode:'מיקוד',
 zoning:'ייעוד במפה',zoningPlan:'תוכנית קובעת ייעוד',policy:'אזור מדיניות תמ״א',preserve:'שימור',danger:'מבנה מסוכן',
 request:'מספר בקשה',permitRef:'מספר היתר',permitDate:'תאריך היתר',expires:'תוקף רשום בהיתר',stage:'שלב רישוי רשום',license:'מסלול רישוי',start:'תחילת עבודה רשומה',siteStage:'מצב אתר הבנייה',
 permitUnits:'יחידות דיור ברישום ההיתר',newFloors:'קומות מגורים בבקשה',demoFloors:'קומות להריסה בבקשה',demolition:'שטח להריסה בבקשה במ״ר'};
const positive=x=>/^[1-9]\d{0,7}$/.test(String(x||''));
const labels=[
 ['old',/(?:דירות קיימות|יחידות דיור קיימות|יחד קיימות|דירות במצב הקיים)/],
 ['people',/(?:דיירים קיימים|דיירים בפועל)/],
 ['evacuate',/(?:בניינים|מבנים) (?:לפינוי|להריסה)/],
 ['buildings',/(?:בניינים|מבנים) (?:חדשים|מוצעים|לבנייה|לבניה)/],
 ['total',/(?:יחידות דיור|דירות|יחד) (?:בסיום|במצב המוצע|מוצעות)/],
 ['returns',/דירות (?:תמורה|להחזר)/],
 ['main',/שטח עיקרי (?:מותר|מוצע)/],['service',/שטח שירות (?:מותר|מוצע)/],
 ['buildingFile',/תיק בניין|תיק בנין/]
].map(([k,re])=>[k,new RegExp('^(?:(?:מספר|מס|סך|סהכ) )?(?:'+re.source+')(?: במר)?\\s*[:=|]?\\s*(\\d{1,9}'+(['main','service'].includes(k)?'(?:\\.\\d{1,2})?':'')+')(?: מר)?[ .]*$')]);
const normalize=v=>String(v||'').replace(/["״׳'\u200e\u200f]/gu,'').replace(/\s+/g,' ').trim();
const pdf=v=>/^https:\/\/(archive\.gis-net\.co\.il|apps\.land\.gov\.il|handasi\.complot\.co\.il|nes\.bartech-net\.co\.il|gisn\.tel-aviv\.gov\.il)\/[\w./%+-]+\.pdf$/i.test(v||'');
function origin(file){
 const u=file.publicOrigin;
 if(pdf(u))return {'archive.gis-net.co.il':'ארכיון הוועדה','gisn.tel-aviv.gov.il':'עיריית תל אביב יפו','apps.land.gov.il':'רמ״י','handasi.complot.co.il':'הוועדה המקומית','nes.bartech-net.co.il':'עיריית נס ציונה'}[new URL(u).hostname]||'מקור ציבורי';
 return 'Google Drive · '+P.detail(file).status;
}
function scan(p,inventory,sources,summary={}){
 const hits=[],docs=[],idPairs=new Set();
 for(const f of inventory){
  if(f.state==='generated')continue;
  const source=sources.find(v=>v.file_id===f.id&&v.modified===f.modified);
  const pages=Array.isArray(source?.passages)?source.passages.slice():[];
  const prior=summary.readings?.[f.id];
  if(prior?.body&&prior.modified===f.modified)pages.push({part:'קריאה קודמת',text:prior.body});
  const doc={file:f,partial:f.state!=='indexed'||!pages.length,hits:[],pages:pages.length};
  docs.push(doc);
  const ids={block:new Set(),parcel:new Set()},candidates=[],addresses=new Set();
  const addr=x=>normalize(x).replace(/^רחוב\s+/,'').replace(/[\s,]+/g,'');
  for(const page of pages){
   for(const raw of String(page.text||'').split(/[\r\n\f]/)){
    const line=normalize(raw);if(!line||line.length>500)continue;
    for(const m of line.matchAll(/(?:^|\s)(גוש|חלקה)\s*(?:מספר|מס)?\s*[:=|]?\s*(\d{1,8})(?![\d.,/\-])/gu))
     if(!/תת\s*$/.test(line.slice(0,m.index)))ids[m[1]==='גוש'?'block':'parcel'].add(m[2]);
    // The permit may print the number before the label in extracted RTL text.
    const pair=line.match(/(?:^|\s)(\d{1,8})\s*\/\s*(\d{1,6})\s+גוש\s*\/\s*חלקה(?:\s|$)/);
    if(pair){ids.block.add(pair[1]);ids.parcel.add(pair[2])}
    const address=line.match(/^כתובת(?: הנכס)?\s*[:=|]\s*(.+)$/);
    if(address)addresses.add(addr(address[1]));
    const status=root.EstatePlanning?.extract(raw,page.part);
    if(status)candidates.push(status);
    for(const [key,rx] of labels){const match=line.match(rx);if(match)candidates.push({key,value:match[1],part:page.part})}
   }
  }
  const permitPage=pages.filter(v=>v.part==='עמוד 1').map(v=>v.text).join('\n').replace(/[\u200e\u200f\u202a-\u202e]/g,'');
  if(f.section===2&&/היתר בניי?ה מספר\s+\d/.test(permitPage)&&/מותר להקים במקום/.test(permitPage)){
   const rx=[['old',/הריסת בניי?ן מגורים[^.\n]{0,140}?המכיל\s*(\d{1,4})\s*יח["״]ד/gu],
    ['permitted',/הקמת בניי?ן מגורים חדש[^.\n]{0,170}?עבור\s*(\d{1,4})\s*יח["״]ד/gu]];
   for(const [key,re] of rx){
    const values=Array.from(permitPage.matchAll(re));
    if(values.length===1&&positive(values[0][1]))candidates.push({key,value:values[0][1],part:'עמוד 1 · '+(key==='old'?'הריסה':'בנייה חדשה')});
   }
  }
  const exactAddress=p.street&&p.house&&p.city&&addresses.size===1&&addresses.has(addr(p.street+' '+p.house+' '+p.city));
  if(exactAddress&&!ids.block.size&&!ids.parcel.size&&p.block&&p.parcel){
   doc.addressOnly=true;
   ids.block.add(String(p.block));ids.parcel.add(String(p.parcel));
  }
  if(ids.block.size===1&&ids.parcel.size===1){
   const block=[...ids.block][0],parcel=[...ids.parcel][0];
   if(!doc.addressOnly){doc.pair={block,parcel};idPairs.add(block+'/'+parcel)}
   if(addresses.size&&!exactAddress){doc.mismatch=true;continue}
   if(!p.block||!p.parcel||+p.block!==+block||+p.parcel!==+parcel){doc.mismatch=!!(p.block&&+p.block!==+block||p.parcel&&+p.parcel!==+parcel);continue}
   for(const c of candidates){
    if(hits.some(v=>v.key===c.key&&v.value===c.value&&v.fileId===f.id))continue;
    const item={...c,fileId:f.id,source:origin(f)+(doc.addressOnly?' · לפי כתובת בלבד':'')+' · '+f.name+' · '+(c.part||'מסמך'),url:f.publicOrigin||'https://drive.google.com/open?id='+encodeURIComponent(f.id),public:pdf(f.publicOrigin),provenance:P.detail(f).status,at:f.modified,sourceModified:f.modified};
    hits.push(item);doc.hits.push(item);
   }
  }
 }
 return {hits,docs,pairs:[...idPairs]};
}
function current(p){
 const v=p.survey;
 if(v&&['market','city','street','house','block','parcel'].every(k=>String(p[k]||'')===v.location?.[k]))return v;
}
const areaKeys=new Set(['plot','main','service','demolition','allowedArea']);
const integralKeys=new Set(['block','parcel','buildingFile','old','people','evacuate','buildings','total','returns','oldFloors','floorMax','year','permitUnits','newFloors','demoFloors','permitted','developerUnits']);
const valueText=v=>v==null?'':String(v).trim().replace(/[\u200e\u200f\u202a-\u202e]/g,'').replace(/\s+/g,' ');
const missingValue=v=>!v||/^(?:…|\.\.\.|[-–—?]+|לא ידוע|טרם נבדק|טרם נמסר|חסר|אין מידע|לבדיקה)$/u.test(v);
function decimalText(value){
 if(!/^[+]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value))return null;
 const [whole,frac='']=value.replace(/[,+]/g,'').split('.');
 const w=whole.replace(/^0+(?=\d)/,'');const f=frac.replace(/0+$/,'');
 return w+(f?'.'+f:'');
}
function observationIdentity(key,h={}){
 const raw=valueText(h.value);if(missingValue(raw))return null;
 const scope=['scope','semanticType','kind','version','revision','documentVersion','basis','stage'].map(k=>valueText(h[k]));
 const rawUnit=valueText(h.unit),areaUnit=v=>/^(?:מ[״"'׳]?ר|מ²|m²|m2|sqm)$/iu.test(v);
 let unit=rawUnit,val=raw,number=null;
 if(areaKeys.has(key)){
  const m=raw.match(/^([+\d,.]+)\s*(מ[״"'׳]?ר|מ²|m²|m2|sqm)?$/iu);
  if(m&&(!rawUnit||areaUnit(rawUnit))){number=decimalText(m[1]);if(number!==null){unit='m²';val=number}}
 }else if(integralKeys.has(key)&&!rawUnit){
  number=decimalText(raw);if(number!==null&&!number.includes('.'))val=number;
 }
 return {id:JSON.stringify([key,unit,scope,val]),value:val,raw,unit,scope};
}
function displayGroups(r){
 const map=new Map();let serial=0;
 const add=(h,channel)=>{
  const identity=observationIdentity(r.key,h),id=identity?.id||JSON.stringify(['missing',serial++]);
  let group=map.get(id);
  if(!group){group={id,value:identity?.value||valueText(h.value),missing:!identity,unit:identity?.unit||'',scope:identity?.scope||[],found:[],received:[]};map.set(id,group)}
  group[channel].push(h);
 };
 for(const h of r.found||[])add(h,'found');
 if(r.received!==''&&r.received!=null)add({value:r.received,source:'מידע שהתקבל · קליטה',provenance:'התקבל',confirmed:false},'received');
 for(const h of r.submitted||[])add(h,'received');
 return [...map.values()];
}
function decisionCoverage(r,server){
 if(!r?.conflict||!server||server.key!==r.key||!Array.isArray(server.observations))return false;
 const current=displayGroups(r).filter(g=>!g.missing);
 const asComparable=x=>({value:x.value,unit:x.unit,scope:x.scope,semanticType:x.semanticType,version:x.semanticVersion,basis:x.basis,stage:x.stage});
 const ids=new Set(server.observations.map(x=>observationIdentity(r.key,asComparable(x))?.id).filter(Boolean));
 if(current.length<2||ids.size!==current.length||current.some(g=>!ids.has(g.id)))return false;
 // Where an original file/version is known, it must be covered exactly. A
 // newer contradictory source absent from the server's current evidence
 // keeps the row red instead of trusting an old approval.
 for(const group of current)for(const h of [...group.found,...group.received]){
  if(h.fileId&&!server.observations.some(x=>x.fileId===h.fileId&&String(x.modified||'')===String(h.sourceModified||h.at||'')&&observationIdentity(r.key,asComparable(x))?.id===group.id))return false;
 }
 return true
}
function rows(ctx){
 const {p,s={},official,geo,documents={hits:[]},verified=[],fieldSources={}}=ctx,i=p.intake||{},out={};
 for(const [k,label] of Object.entries(tags))out[k]={key:k,label,received:i[k]??'',found:[],submitted:[]};
 const add=(k,value,source,url,confirmed=false,received=false,at=null,provenance='',meta={})=>{
  if(value==null||value===''||!out[k])return;
  const list=out[k][received?'submitted':'found'];
  const qualifiers=Object.fromEntries(['unit','scope','semanticType','kind','version','revision','documentVersion','basis','stage','fileId','ref','sourceModified','sourceDate'].filter(k=>meta[k]!=null).map(k=>[k,meta[k]]));
  const item={value:String(value),source,url,confirmed,at,provenance:provenance||(received?'מקור ראשוני טרם אותר':P.authority(url)&&!/פרטי הכרטיס|כרטיס הנכס/.test(source||'')?'נוצר':'מקור ראשוני טרם אותר'),...qualifiers};
  if(!list.some(x=>JSON.stringify(x)===JSON.stringify(item)))list.push(item);
 };
 const survey=current(p);
 for(const [list,at] of [[survey?.municipal?.findings,survey?.municipal?.at],[survey?.register?.findings,survey?.register?.at],[geo?.municipal?.findings,geo?.municipal?.at],[geo?.crossCheck?.findings,geo?.crossCheck?.date]])
  for(const [k,h] of Object.entries(list||{}))if(Object.hasOwn(tags,k)&&h)add(k,h.value,h.source,h.url,h.confirmed===true,false,h.at||h.date||at,'נוצר',h);
 if(geo?.national?.cad)for(const k of ['block','parcel'])add(k,geo.national.cad[k],geo.national.source,geo.national.url,false,false,geo.national.at||geo.date,'נוצר');
 const map=geo?.state==='review'&&geo.cad;
 const parcelURL='https://www.gov.il/apps/mapi/parcel_address/parcel_address.html';
 for(const k of ['block','parcel']){
  if(official)add(k,official[k],'שכבת חלקות מפ״י',parcelURL,true,false,official.at,'נוצר');
  else if(s[k])add(k,s[k],'מסמכי הוועדה',s.cityInfo,true);
  else if(map&&!out[k].found.length)add(k,map[k],'זיהוי במפת חלקות',parcelURL,false,false,geo.date,'נוצר');
  else if(p[k]&&!i[k]&&!out[k].found.length)add(k,p[k],p.located?.[k]||'כרטיס הנכס · לבדיקה',null,false,false,null,'מקור לא אומת');
 }
 if(official?.area)add('plot',official.area,'שכבת חלקות מפ״י',parcelURL,true,false,official.at,'נוצר');
 else if(s.area)add('plot',s.area,'מידע חלקה שנבדק',s.cityInfo,true);
 else if(map&&!out.plot.found.length)add('plot',map.area,'שכבת חלקות',parcelURL);
 const archive=official?.rows?.find(x=>x.buildings);
 for(const x of archive?.buildings||[])add('buildingFile',x,'ארכיון הוועדה',archive.source,archive.buildings.length===1&&archive.state==='ok',false,official?.at,'נוצר');
 const evidence=(k,x)=>{if(x?.grade==='verified'&&x.url)add(k,x.value,[x.source,x.source_page&&'עמוד '+x.source_page].filter(Boolean).join(' · '),x.url,true,false,x.source_date,x.kind==='received'?'התקבל':'נוצר')};
 evidence('buildingFile',fieldSources.building_file);evidence('request',fieldSources.permit_application);evidence('permitRef',fieldSources.signed_permit);
 if(!fieldSources.building_file&&s.buildingFile)add('buildingFile',s.buildingFile,'סיכום הוועדה השמור בכרטיס · מסמך ראשוני טרם אותר',null,false,false,null,'מקור ראשוני טרם אותר');
 else if(!fieldSources.building_file&&p.buildingFile&&!archive?.buildings?.length&&!out.buildingFile.found.some(h=>+h.value===+p.buildingFile))add('buildingFile',p.buildingFile,'פרטי הכרטיס · מסמך ראשוני טרם אותר');
 if(p.permitRef&&!fieldSources.permit_application&&!out.permitRef.found.some(h=>h.value===String(p.permitRef))&&!out.request.found.some(h=>h.value===String(p.permitRef)))add('request',p.permitRef,'מספר בקשה או היתר שנרשם בכרטיס · סוג המספר טרם אומת',null);
 if(fieldSources.signed_permit?.grade==='pending'&&fieldSources.signed_permit.status)add('permitStatus',fieldSources.signed_permit.status,'סטטוס שנשמר בתיק',null,false,false,fieldSources.signed_permit.status_asof);
 if(positive(s.existingUnits?.value))add('old',s.existingUnits.value,s.existingUnits.source,s.existingUnits.url,true);
 for(const f of verified)if(f.metric==='currentUnits'&&positive(f.value))add('old',f.value,f.source,f.url,true,false,f.asof);
 for(const hit of documents.hits)add(hit.key,hit.value,hit.source,hit.url,false,!hit.public,hit.at,hit.provenance,hit);
 for(const r of Object.values(out)){
  const groups=displayGroups(r).filter(x=>!x.missing);
  r.conflict=groups.length>1;
  r.confirmed=r.conflict?undefined:r.found.find(x=>x.confirmed&&!missingValue(valueText(x.value)));
  r.match=!r.conflict&&!!r.confirmed&&groups.some(x=>x.found.length&&x.received.length);
 }
 return out
}
function prefill(p,s,facts=[]){
 const verified=facts.filter(f=>root.EstateCore?.grade(f.payload)==='verified').map(f=>f.payload);
 const data=rows({p,s,verified}),out={};
 for(const k of ['old','plot','people','evacuate','buildings','total','returns','main','service']){
  const r=data[k];
  if(r.conflict)continue;
  if(r.confirmed&&k!=='plot')out[k]=r.confirmed.value;
  else if(k!=='plot'&&r.received!=='')out[k]=String(r.received)
 }
 return out
}
const api={current,rows,scan,tags,origin,pdf,prefill,positive,observationIdentity,displayGroups,decisionCoverage};
if(typeof module!=='undefined')module.exports=api;else root.EstateFindings=api;
})(globalThis);
