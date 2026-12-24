// Public survey. Only street, house and municipal map coordinates go to the GIS.
(function(root){
'use strict';
const base='https://gisn.tel-aviv.gov.il/arcgis/rest/services/IView2/MapServer/';
const layers={527:'כתובות',524:'חלקות',513:'מבנים',772:'בקשות והיתרים',511:'שכונות',837:'ייעודי קרקע',528:'תוכניות',682:'שימור',591:'מבנים מסוכנים',499:'אתרי בנייה',801:'מדיניות תמ״א'};
const clean=x=>String(x??'').trim().replace(/\s+/g,' ').slice(0,380);
const key=x=>clean(x).replace(/[^\p{L}\d]/gu,'');
const number=v=>/^[1-9]\d{0,9}$/.test(v);
const date=x=>typeof x==='number'&&x>0&&x<4102444800000?new Date(x).toLocaleDateString('he-IL',{timeZone:'Asia/Jerusalem'}):'';
async function read(url){
 const r=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(14000)});
 if(!r.ok)throw Error('network');
 const text=await r.text();if(text.length>3000000)throw Error('size');
 return JSON.parse(text);
}
async function lookup(p,request=read){
 if(p.market!=='IL'||!/^תלאביב(?:יפו)?$/.test(key(p.city)))return null;
 const street=clean(p.street).replace(/^רחוב\s+/,''),house=clean(p.house).replace(/\s/g,'');
 const m=house.match(/^([1-9]\d{0,3})[א-ת]?$/u);
 if(!m||!/^[-\p{L}\d '"״׳.]{1,70}$/u.test(street))return {state:'address'};
 const urls={},failed=[],findings={},checks=[],plans=[],permits=[];
 const survey={state:'address',at:new Date().toISOString(),failed,findings,checks,plans,permits};
 async function query(id,args){
  const url=urls[id]=base+id+'/query?'+new URLSearchParams({where:'1=1',outFields:'*',returnGeometry:false,f:'json',...args});
  try{
   const d=await request(url);
   if(d.error||d.exceededTransferLimit||!Array.isArray(d.features)||d.features.some(f=>!f?.attributes))throw Error('invalid');
   checks.push({label:layers[id],count:d.features.length,url});
   return d.features.map(x=>x.attributes);
  }catch{failed.push(layers[id]);return []}
 }
 const a=(await query(527,{where:"t_rechov='"+street.replaceAll("'","''")+"' AND ms_bayit="+m[1],outFields:'t_ktovet_melea,t_rechov,ms_bayit,t_bayit_veknisa,ms_gush,ms_chelka,lon,lat,x,y,date_import'}))
   .filter(v=>clean(v.t_rechov)===street&&+v.ms_bayit===+m[1]&&clean(v.t_bayit_veknisa).replace(/\s/g,'')===house);
 if(!a.length)return survey;
 if(a.length!==1)return {...survey,state:'ambiguous'};
 const {ms_gush:block,ms_chelka:parcel,lon,lat}=a[0];
 if(!number(block)||!number(parcel)||!(lon>34&&lon<35&&lat>31&&lat<33))return survey;
 if(p.block&&+p.block!==+block||p.parcel&&+p.parcel!==+parcel)return {...survey,state:'conflict'};
 const point={geometry:lon+','+lat,geometryType:'esriGeometryPoint',inSR:4326,spatialRel:'esriSpatialRelIntersects'};
 const [lots,buildings,requests,areas,zones,planning,preserve,danger,sites,policy]=await Promise.all(
  [524,513,772,511,837,528,682,591,499,801].map(id=>query(id,point)));
 if(lots.length>1||lots.some(x=>+x.ms_gush!==+block||+x.ms_chelka!==+parcel))return {...survey,state:'conflict'};
 const lot=lots[0],building=buildings.length===1?buildings[0]:null;
 survey.cad={block:+block,parcel:+parcel,city:clean(p.city)};
 survey.state='review';
 function add(k,v,id,confirmed=true,url=urls[id]){
  if(clean(v))findings[k]={value:clean(v),source:'עיריית תל אביב יפו · '+layers[id],url,confirmed};
 }
 add('block',block,527);add('parcel',parcel,527);
 if(+lot?.ms_shetach_rashum>0){add('plot',lot.ms_shetach_rashum,524);survey.cad.area=+lot.ms_shetach_rashum}
 if(areas.length===1)add('neighborhood',areas[0].shem_shchuna,511);
 if(zones.length===1&&+zones[0].ms_gush===+block){
  add('zoning',zones[0].t_yeud_karka,837,false);add('zoningPlan',zones[0].st_taba_kavaa_yeud,837,false);
 }
 if(building){
  add('structure',building.t_sug_mivne,513);
  if(+building.year>=1800&&+building.year<=new Date().getFullYear())add('year',building.year,513);
  if(number(building.ms_komot))add('oldFloors',building.ms_komot,513);
  add('columns',building.t_amudim,513);
 }
 if(preserve.length)add('preserve','נמצאה חפיפה במפה. יש לבדוק הוראות שימור',682,false);
 if(danger.length)add('danger','נדרשת בדיקת צו במקור העירוני',591,false);
 if(policy.length===1)add('policy',policy[0].zone_desc,801,false);
 for(const x of planning.sort((a,b)=>(a.t_hekef==='כלל עירונית')-(b.t_hekef==='כלל עירונית')||b.tr_shinuy_status-a.tr_shinuy_status)){
  if(!number(x.id_taba)||!clean(x.taba)||plans.length>=250)continue;
  plans.push({updated:x.tr_shinuy_status||null,number:clean(x.taba),name:clean(x.shem_taba),status:clean(x.t_status),scope:clean(x.t_hekef),
    url:'https://gisn.tel-aviv.gov.il/tabaot/docs.aspx?'+new URLSearchParams({id_taba:x.id_taba,st_taba:clean(x.taba),mode:'internet'})});
 }
 const matches=requests.filter(x=>!Number(x.protected)&&key(x.addresses)===key(street+house)&&
    (!building||!number(x.building_num)||+x.building_num===+building.id_binyan));
 for(const x of matches.slice(0,50)){
  permits.push({id:clean(x.permission_num),request:clean(x.request_num),status:clean(x.building_stage),date:date(x.permission_date),
    kind:clean(x.sug_bakasha),description:clean(x.tochen_bakasha),url:urls[772]});
 }
 const files=[...new Set(matches.map(x=>x.ms_tik_binyan).filter(number))];
 if(files.length===1){
  const id=String(files[0]).padStart(8,'0');
  add('buildingFile',id,772,true,'https://archive-binyan.tel-aviv.gov.il/Pages/results.aspx?owstikid='+id);
  const site=sites.filter(x=>+x.ms_tik_binyan===+id);
  if(site.length===1)add('siteStage',site[0].matzav_bniya,499,false);
 }
 const issued=matches.filter(x=>number(x.permission_num)&&date(x.permission_date));
 if(issued.length===1){
  const x=issued[0],body=String(x.tochen_bakasha||'');
  add('permitRef',x.permission_num,772);add('permitDate',date(x.permission_date),772);
  add('expires',date(x.expiry_date),772);add('stage',x.building_stage,772);
  add('request',x.request_num,772);add('license',x.maslul_rishuy,772);
  add('start',date(x.tr_hathalat_bniya),772);
  if(number(x.yechidot_diyur)){
   add('permitUnits',x.yechidot_diyur,772);
   const n=body.match(/כמות יח["״]?ד מבוקשות\s*:\s*(\d+)/);
   if(x.sw_tama_38_chadash==='כן'&&+n?.[1]===+x.yechidot_diyur&&/בניי?ה חדשה/.test(x.sug_bakasha))add('total',x.yechidot_diyur,772,false);
  }
  add('newFloors',body.match(/כמות קומות מגורים\s*:\s*(\d+)/)?.[1],772,false);
  add('demoFloors',body.match(/מספר קומות להריסה\s*:\s*(\d+)/)?.[1],772,false);
  add('demolition',body.match(/שטח הריסה\s*(?:\([^)]*\))?\s*:\s*(\d+(?:\.\d+)?)(?=\s*(?:,|$))/)?.[1],772,false);
 }
 return survey;
}
const api={lookup};
if(typeof module!=='undefined')module.exports=api;else root.EstateTelAviv=api;
})(globalThis);
