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
  const d=detail(file);return '('+[d.status,d.source||'Google Drive'].filter(Boolean).join(' · ')+')';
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
 const api={authority,detail,fileLabel,linkLabel,classification,materials,title};
 if(typeof module!=='undefined')module.exports=api;else root.MatrixProvenance=api;
})(globalThis);
