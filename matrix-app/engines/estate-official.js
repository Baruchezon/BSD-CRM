'use strict';
// Use only cadastral numbers for the public lookup. No CRM credentials, user IDs or addresses leave the application.
const {parcels,plans}=require('./estate-map');
const resource='a1a91496-d692-4420-bc21-3487600b71a5';
const municipal=require('./estate-municipal');
const plain=v=>String(v??'').replace(/[\u0000-\u001f\u202a-\u202e]/g,' ').trim().slice(0,160);
const norm=s=>plain(s).replace(/[^\p{L}\d]/gu,'').replace(/יי/g,'י');
const cityKey=v=>norm(v).replace(/^תלאביב(?:יפו)?$/,'תלאביביפו');
const specs=[
 ['gvulot_retzef/1','רשות מקומית','Muni_Heb'],
 ['gvulot_retzef/3','מרחב תכנון','MT_Heb'],
 ['Xplan/1','תוכניות במינהל התכנון','pl_number'],
 ['Xplan_77_78/1','סעיפים 77 ו 78','pl_number'],
 ['Shimour/1','שימור נקודתי','NAME'],
 ['Shimour/2','מתחמי שימור','NAME'],
 ['tma_70/6','גבול תמ״א 70','PLAN_NAME'],
 ['tma_70/5','ייעודים בתמ״א 70','MAVAT_NAME'],
 ['road_compilation/3','תוכניות דרכים','NAME'],
 ['train_compilation/0','מסילות ברזל','NAME'],
 ['vatmal_mitchamim_muchrazim/0','מתחמים מוכרזים של הוותמ״ל','NAME']
];
async function transport(url,until,body){
 const target=new URL(url);if(target.protocol!=='https:'||target.username||target.password||target.port||!['services8.arcgis.com','ags.iplan.gov.il','data.gov.il','handasi.complot.co.il'].includes(target.hostname))throw Error('destination');
 const ms=Math.min(12000,until-Date.now());if(ms<400)throw Error('deadline');
 const r=await fetch(url,{method:body?'POST':'GET',body,signal:AbortSignal.timeout(ms),redirect:'error',credentials:'omit'});
 if(!r.ok)throw Error('status');
 const parts=[];let size=0;
 for await(const v of r.body){size+=v.length;if(size>3000000)throw Error('size');parts.push(v)}
 return Buffer.concat(parts).toString('utf8');
}
function identify(row,authority){
 if(!row||row.kind!=='asset'||row.archived!==false||row.payload?.market!=='IL')throw Error('identity');
 const p={...row.payload};
 if(authority&&['market','city','street','house'].every(k=>p[k]===authority.inputs?.[k])){
  for(const k of ['block','parcel','buildingFile','lot']){
   const s=authority.summary?.[k];
   if(p[k]&&s&&String(p[k])!==String(s))throw Error('identity');
   if(!p[k]&&s)p[k]=s;
  }
 }
 if(![p.block,p.parcel].every(v=>/^[1-9]\d{0,7}$/.test(v))||!cityKey(p.city))throw Error('identity');
 return {block:+p.block,parcel:+p.parcel,city:p.city};
}
function localRequest(html,p,id,url){
 const cells=s=>plain(s.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' '));
 const h=label=>cells(html.match(new RegExp(label+':\\s*</div>\\s*<div[^>]*>([^<]*)<'))?.[1]||'');
 if(!p.street||!p.house||h('מספר הבקשה')!==id||!html.includes('getGush('+p.block+','+p.parcel+')'))return;
 const address=h('כתובת').replace(/^רח(?:וב|['׳])?\s+/,'');
 const name=v=>plain(v).replace(/^רחוב\s+/,'').replace(/[\s'"׳״]/g,'').replace(/יי/g,'י');
 if(name(address)!==name(p.street+p.house+p.city)&&name(address)!==name(p.street+p.house))return;
 const fields=new Map();
 for(const [tr] of html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)){
  const parts=[...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(x=>cells(x[1]));
  if(parts.length===2)fields.set(parts[0],parts[1]);
 }
 const out={id,url,date:h('תאריך הגשה'),kind:fields.get('סוג הבקשה'),file:fields.get('מספר תיק בניין')};
 if(!/^\d{1,12}$/.test(out.file))delete out.file;
 const units=fields.get('סך מספר יחידות דיור המבוקשות');
 if(/^[1-9]\d{0,4}$/.test(units))out.requested=units;
 for(const [k,label] of [['main','שטח עיקרי'],['service','שטח שירות']]){
  const v=fields.get(label);if(/^\d+(?:\.\d+)?$/.test(v)&&+v>0)out[k]=v;
 }
 if(/היתר|בניי?ה/.test(out.kind||''))out.description=fields.get('תיאור הבקשה');
 return out;
}
async function inspect(input,read=transport,location={}){
 const p={...input,street:location.street,house:location.house};
 const {block,parcel,city}=p,until=Date.now()+38000;
 const get=async (u,b)=>JSON.parse(await read(u,until,b));
 const endpoint=parcels+'/query?'+new URLSearchParams({where:'GUSH_NUM='+block+' AND PARCEL='+parcel,outSR:2039,returnGeometry:true,outFields:'*',f:'json'});
 const cad=await get(endpoint),feature=cad.features?.[0],a=feature?.attributes,rings=feature?.geometry?.rings;
 if(cad.error||cad.spatialReference?.wkid!==2039||cad.exceededTransferLimit||cad.features?.length!==1||a?.GUSH_NUM!==block||a.PARCEL!==parcel||a.GUSH_SUFFI!==0||cityKey(a.LOCALITY_N)!==cityKey(city))throw Error('identity');
 const result={at:new Date().toISOString(),block,parcel,city:plain(a.LOCALITY_N),area:+a.LEGAL_AREA>0?+a.LEGAL_AREA:null,shape:+a.Shape__Area>0?+a.Shape__Area:null,sourceDate:plain(a.SYS_DATE),rows:[]};
 const jobs=[];
 function add(label,source,fn){
  const r={label,source,state:'unavailable'};result.rows.push(r);
  jobs.push(async()=>{try{const v=await fn();Object.assign(r,v,{state:v.partial?'partial':v.count?'ok':'empty'})}catch{/* isolate upstream failures */}});
 }
 add('משרד המשפטים · סוג בעלות','https://data.gov.il/datasets/ministry_of_justice/tabu_asset',async()=>{
  const d=await get('https://data.gov.il/api/3/action/datastore_search?'+new URLSearchParams({resource_id:resource,filters:JSON.stringify({'גוש':block,'חלקה':parcel}),limit:501}));
  const v=d.result,records=v?.records;
  if(!d.success||v.resource_id!==resource||v.filters?.['גוש']!==block||v.filters?.['חלקה']!==parcel||!Array.isArray(records)||!Number.isInteger(v.total)||v.total<records.length)throw Error('ownership');
  const names=records.map(x=>{
   if(x['גוש']!==block||x['חלקה']!==parcel||!plain(x['סוג בעלות'])||!Number.isInteger(x['תת חלקה']))throw Error('identity');
   return (x['תת חלקה']?'תת חלקה '+x['תת חלקה']:'חלקה')+' · '+plain(x['סוג בעלות']);
  });
  return {count:names.length,items:names.slice(0,60),partial:v.total>names.length||names.length>60};
 });
 if(Number.isInteger(a.LOCALITY_I)&&a.LOCALITY_I>0){
  const dataset='f65a0daf-f737-49c5-9424-d378d52104f5';
  const url='https://data.gov.il/api/3/action/datastore_search?'+new URLSearchParams({resource_id:dataset,filters:JSON.stringify({SemelYeshuv:a.LOCALITY_I}),limit:501});
  add('הרשות הממשלתית להתחדשות עירונית · מתחמים ביישוב',url,async()=>{
   const response=await get(url),r=response?.result;
   if(!response.success||r?.resource_id!==dataset||r.filters?.SemelYeshuv!==a.LOCALITY_I||!Array.isArray(r.records)||!Number.isInteger(r.total)||r.total<r.records.length)throw Error('schema');
   const records=r.records.map(row=>{
    if(+row.SemelYeshuv!==a.LOCALITY_I||!row.MisparMitham)throw Error('locality');
    const data={};
    for(const k of ['MisparMitham','ShemMitcham','YachadKayam','YachadMutza','TaarichHachraza','MisparTochnit','SachHeterim','Maslul','ShnatMatanTokef','Bebitzua','Status'])data[k]=plain(row[k]);
    if(/^https:\/\/mavat\.iplan\.gov\.il\/SV4\/[0-9/]+$/.test(row.KishurLatar))data.planUrl=row.KishurLatar;
    return data;
   });
   result.renewal={source:url,records};
   return {items:['ספירה לכל היישוב. נדרשת התאמת חלקה ותוכנית לכל מתחם.'],count:records.length,partial:r.total>records.length};
  });
 }
 function localChecks(site){
 result.site=site;
  const local='https://handasi.complot.co.il/magicscripts/mgrqispi.dll?appname=cixpa&prgname=GetGushFile&siteid='+site+'&g='+block+'&h='+parcel+'&arguments=siteid,g,h';
  const unified=local.replace('GetGushFile','GetUnifiedFile');
  add('ועדה מקומית · תיקי בניין ובקשות',unified,async()=>{
   const html=await read(unified,until);
   const title=html.match(/>גוש<\/span>[^<]*<strong>(\d+)<\/strong>[^<]*<span[^>]*>חלקה<\/span>[^<]*<strong>(\d+)<\/strong>/);
   if(title&&(+title[1]!==block||+title[2]!==parcel))throw Error('parcel');
   const direct=html.includes('getGush('+block+','+parcel+')');
   if(!direct&&!title)throw Error('parcel');
   const ids=pattern=>[...new Set([...html.matchAll(pattern)].map(x=>x[1]))];
   const buildings=ids(/getBuilding\((\d{1,10})\)/g),requests=ids(/getRequest\((\d{1,10})\)/g);
   const items=[...buildings.map(k=>'תיק בניין '+k),...requests.map(k=>'בקשה '+k)];
   const links=[...buildings.map(id=>({title:'תיק בניין '+id,url:local.replace('GetGushFile','GetTikFile').split('&g=')[0]+'&t='+id+'&arguments=siteid,t'})),
    ...requests.map(id=>({title:'בקשה '+id,url:local.replace('GetGushFile','GetBakashaFile').split('&g=')[0]+'&b='+id+'&arguments=siteid,b'}))];
   const checked=[];
   if(p.street&&p.house){
    const sample=requests.slice(0,6);
    async function detail(){
     while(sample.length&&Date.now()<until-800){
      const id=sample.shift(),url=links.find(x=>x.title==='בקשה '+id).url;
      try{const r=localRequest(await read(url,until),p,id,url);if(r)checked.push(r)}catch{/* Optional municipal details */}
     }
    }
    await Promise.all([detail(),detail()]);
   }
   const scoped=[...new Set(checked.map(x=>x.file).filter(Boolean))];
   const verifiedLinks=checked.map(x=>({title:'בקשה '+x.id,url:x.url,date:x.date}));
   const usable=direct&&!p.street?buildings:scoped.length?scoped:direct&&buildings.length===1?buildings:[];
   if(!direct)items.unshift('חלקות המשך בתיק. אימות לפי כתובת הבקשה נדרש לפני שיוך לבניין.');
   const visible=links.filter(x=>usable.some(b=>x.title==='תיק בניין '+b));
   if(!p.street&&direct)visible.push(...links.filter(v=>v.title.startsWith('בקשה ')));
   return {count:items.length,items:items.slice(0,60),buildings:usable.slice(0,60),links:[...visible,...verifiedLinks].slice(0,60),
    applications:checked,changedParcels:!direct,partial:items.length>60||!direct||!!p.street&&requests.length>checked.length};
  });
  add('ועדה מקומית · תוכניות בתוקף',local,async()=>{
   const html=await read(local,until);
   if(/בחלקה זו חלו שינויים|עברה פרצלציה|מגרש זה חל על יותר מחלקת מקור אחת/.test(html)){
    const changes=[...new Set([...html.matchAll(/getGush\((\d+),(\d+)\)/g)].map(m=>m[1]+'/'+m[2]))].slice(0,24);
    return {count:changes.length,partial:true,changedParcels:true,items:['נדרשת התאמת רישום החלקה לפני קביעת זכויות. מועמדות לבדיקה בלבד · '+changes.join(' · ')]};
   }
   if(!html.includes('getUnified('+block+','+parcel+')'))throw Error('identity');
   const table=html.split('id="table-taba"')[1]?.split('</table>')[0];
   if(!table)throw Error('schema');
   const items=[],links=[];
   for(const [tr] of table.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)){
    const number=tr.match(/getTaba\((\d+)\)">([^<]+)/);
    if(number&&/>\s*בתוקף\s*</.test(tr)){
     const title=plain(number[2]);items.push(title);
     links.push({title:'תכנית בתוקף '+title,date:tr.match(/>(\d{2}\/\d{2}\/\d{4})</)?.[1],url:local.replace('GetGushFile','GetTabaFile').split('&g=')[0]+'&n='+number[1]+'&arguments=siteid,n'});
    }
   }
   if(!items.length)throw Error('schema');
   return {count:items.length,items:items.slice(0,60),links:links.slice(0,60),partial:items.length>60};
  });
 }
 const site=municipal(city);
 if(site)localChecks(site);else result.localManual=true;
 const polygon=Array.isArray(rings)&&rings.length&&rings.every(r=>Array.isArray(r)&&r.length>=4&&r.every(v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite))&&r[0][0]===r.at(-1)[0]&&r[0][1]===r.at(-1)[1]);
 for(const [key,label,field] of specs){
  const endpoint=plans+key.replace('/','/MapServer/');
  add(label,endpoint,async()=>{
   if(!polygon)throw Error('geometry');
   const query=new URLSearchParams({geometry:JSON.stringify({rings}),inSR:2039,geometryType:'esriGeometryPolygon',spatialRel:'esriSpatialRelIntersects',returnGeometry:false,outFields:'*',f:'json'});
   if(query.toString().length>200000)throw Error('size');
   const d=await get(endpoint+'/query',query);
   if(d.error||!Array.isArray(d.features))throw Error('schema');
   const items=d.features.slice(0,60).map(({attributes:v})=>{
    if(!v||typeof v!=='object'||!Object.keys(v).length)throw Error('schema');
    if(field==='pl_number'&&v.pl_number)return [v.pl_number,v.pl_name,v.internet_short_status||v.station_desc].map(plain).filter(Boolean).join(' · ');
    return plain(v[field])||plain(v.MAVAT_NAME)||plain(v.PLAN_NAME)||'נדרשת בדיקה במפה';
   });
   return {items:[...new Set(items)],count:d.features.length,partial:!!d.exceededTransferLimit||d.features.length>60};
  });
 }
 async function worker(){while(jobs.length)await jobs.shift()()}
 await Promise.all(Array.from({length:4},worker));
 if(!site){
  const district=result.rows.find(r=>r.label==='מרחב תכנון'&&r.state==='ok'&&r.items.length===1);
  const council=district&&municipal(district.items[0]);
  if(council){delete result.localManual;localChecks(council);await Promise.all([worker(),worker()])}
 }
 return result;
}
module.exports={inspect,identify,localRequest};
