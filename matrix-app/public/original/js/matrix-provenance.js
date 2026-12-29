(function(root){
 'use strict';
 const names=Object.freeze({
  'archive.gis-net.co.il':'ארכיון הוועדה המקומית',
  'gisn.tel-aviv.gov.il':'עיריית תל אביב-יפו',
  'www.tel-aviv.gov.il':'עיריית תל אביב-יפו',
  'tel-aviv.gov.il':'עיריית תל אביב-יפו',
  'nes.bartech-net.co.il':'עיריית נס ציונה',
  'rechovot.complot.co.il':'עיריית רחובות',
  'handasi.complot.co.il':'מערכת הוועדה המקומית',
  'mg2.gis-net.co.il':'GIS · מפת הרשות',
  'mavat.iplan.gov.il':'מינהל התכנון',
  'ags.iplan.gov.il':'מינהל התכנון',
  'www.iplan.gov.il':'מינהל התכנון',
  'apps.land.gov.il':'רשות מקרקעי ישראל',
  'www.govmap.gov.il':'גובמאפ',
  'govmap.gov.il':'גובמאפ',
  'data.gov.il':'מאגר המידע הממשלתי',
  'www.over.org.il':'גרסאות לעם',
  'maps.google.com':'Google Maps',
  'drive.google.com':'Google Drive'
 });
 function authority(url){
  try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||u.port)return '';const h=u.hostname.toLowerCase();
   if(h==='www.gov.il'||h==='gov.il'){
    if(/\/mapi\/|\/parcel_address\//i.test(u.pathname))return 'מרכז מיפוי ישראל';
    if(/real_estate_(?:information|selfshuma)/i.test(u.pathname))return 'רשות המסים';
    if(/land_registration_extract|common_house_files/i.test(u.pathname))return 'הרשות לרישום והסדר זכויות מקרקעין';
    if(/contact_committee_institution/i.test(u.pathname))return 'מינהל התכנון';
    return 'Gov.il';
   }
   if(h==='www.google.com'&&u.pathname.startsWith('/maps'))return 'Google Maps';
   return names[h]||'';
  }catch{return ''}
 }
 const clean=x=>typeof x==='string'?x.trim().slice(0,160):'';
 function detail(file={}){
  const source=clean(file.sourceName)||clean(file.sourceAuthority)||clean(file.provenanceSource);
  const origin=authority(file.publicOrigin),publicAuthority=origin&&!['Google Drive','Google Maps','Gov.il'].includes(origin);
  const supplied=['received','provided'].includes(file.provenance);
  const explicitCreated=file.state==='generated'||['generated','collected','authority'].includes(file.provenance);const created=!supplied&&(explicitCreated||!!publicAuthority);
  return {status:supplied&&explicitCreated?'מקור לא אומת':created?'נוצר':supplied?'התקבל':'מקור לא אומת',source:source||origin||(file.state==='generated'?'MATRIX':'')};
 }
 function fileLabel(file={}){
  const d=detail(file),e=file.origin_evidence;
  const unresolved=d.status==='מקור לא אומת'&&e?.status==='primary_source_unlocated'&&e.registered_file_id===file.id&&e.source_modified===file.modified;
  return '('+[unresolved?'מקור ראשוני טרם אותר':d.status,unresolved&&clean(e.registered_parent_name)?'Google Drive · '+clean(e.registered_parent_name):d.source||'Google Drive'].filter(Boolean).join(' · ')+')';
 }
 function linkLabel(url,explicit='',collected=false){
  const source=clean(explicit)||authority(url);
  return '('+[collected?'נוצר':source?'מקור':'מקור לא אומת',source||(collected?'מקור לא אומת':'')].filter(Boolean).join(' · ')+')';
 }
 function classification(file={}){
  const c=file.contentClassification;
  return c?.verified===true&&clean(c.label)?clean(c.label):'טרם סווג';
 }
 function materials(files=[]){
  const dedup=new Map();
  for(const f of files)if(typeof f?.id==='string'&&/^[-\w]{10,150}$/.test(f.id)&&clean(f.name)&&detail(f).status!=='נוצר'&&!dedup.has(f.id))dedup.set(f.id,f);
  return [...dedup.values()];
 }
 function title(name,label){return [name,label].filter(Boolean).join(' ')}
 const fid=v=>typeof v==='string'&&/^[-\w]{10,150}$/.test(v);
 const sha=v=>typeof v==='string'&&/^[0-9a-f]{64}$/i.test(v);
 function documentFileId(file={}){
  const c=file.origin_copy,v=file.verifiedChecksum;
  if(fid(file.id)&&fid(c?.id)&&c.id!==file.id&&c.source_id===file.id&&c.source_modified===file.modified&&['received','generated'].includes(c.kind)&&sha(c.sha256)&&v?.verified===true&&v.algorithm==='sha256'&&v.documentModified===file.modified&&v.value===c.sha256)return c.id;
  return fid(file.id)?file.id:'';
 }
 function direct(url){
  try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
   if(u.hostname==='drive.google.com')return /^\/file\/d\/[-\w]{10,150}\/view$/.test(u.pathname)||u.pathname==='/open'&&fid(u.searchParams.get('id'))?u.href:'';
   if(/^\/?$|\/search[^/]*\/?$|\/service\/|\/contact_committee_institution\/?$/i.test(u.pathname)&&!u.hash)return '';
   return (authority(u.href)||u.pathname.split('/').filter(Boolean).length>1)&&u.href!==u.origin+'/'?u.href:'';
  }catch{return ''}
 }
 function fieldEvidence(manifest={},card={}){
  const out={},fs=manifest.field_sources||{},inventory=Array.isArray(manifest.inventory)?manifest.inventory:[];
  for(const key of ['building_file','permit_application','signed_permit']){
   const x=fs[key];if(!x||typeof x!=='object')continue;
   const expected=key==='building_file'?card.buildingFile:key==='permit_application'?card.permitRef:null;
   const val=String(x.value??'').trim(),match=!expected||String(expected)===val||key==='permit_application'&&/^\d+$/.test(String(expected))&&val.startsWith(expected+'/');
   if(!match)continue;
   if(key==='signed_permit'&&!val&&x.grade==='pending'){out[key]={value:'',grade:'pending',status:clean(x.status),status_asof:clean(x.status_asof)};continue}
   if(!/^\d{1,12}(?:[/\\]\d{1,4})?$/.test(val))continue;
   const row=inventory.find(f=>fid(f.id)&&f.id===x.original_file_id),copy=row?.origin_copy;
   if(!row||!fid(copy?.id)||copy.id!==x.local_origin_copy_id||copy.source_id!==row.id||copy.source_modified!==row.modified||!sha(copy.sha256)||copy.sha256!==x.verified_sha256)continue;
   const checksum=row.verifiedChecksum;
   if(checksum?.verified!==true||checksum.algorithm!=='sha256'||checksum.value!==copy.sha256||checksum.documentModified!==row.modified||x.grade!=='verified'||!/^\d{4}-\d{2}-\d{2}$/.test(x.source_date||''))continue;
   const page=clean(String(x.source_page??'')),source=clean(x.authority)||'מסמך מקור בתיק';
   out[key]={value:val,grade:'verified',source,source_page:page,source_date:x.source_date,url:'https://drive.google.com/file/d/'+copy.id+'/view',original_file_id:row.id,source_url:direct(x.source_url),status:clean(x.status),status_asof:clean(x.status_asof),status_source_url:direct(x.status_source_url),kind:copy.kind};
  }
  return out;
 }
 const api={authority,detail,fileLabel,linkLabel,classification,materials,title,direct,fieldEvidence,documentFileId};
 if(typeof module!=='undefined')module.exports=api;else root.MatrixProvenance=api;
})(globalThis);
