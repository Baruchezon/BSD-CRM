'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const city=require('../js/estate-telaviv'),archive=require('../js/estate-registers'),E=require('../js/estate-findings');
const p={city:'תל אביב',street:'רחוב בדיקה',house:'1',market:'IL',terms:'private-notes'};
const addr={t_rechov:'בדיקה',ms_bayit:1,t_bayit_veknisa:'1 ',ms_gush:123,ms_chelka:5,lon:34.8,lat:32.08};
const permit={addresses:'בדיקה 1',building_num:42,ms_tik_binyan:12345,permission_num:290,permission_date:1700000000000,yechidot_diyur:19,sw_tama_38_chadash:'כן',sug_bakasha:'בניה חדשה',tochen_bakasha:'כמות יח"ד מבוקשות: 19, שטח הריסה (מ"ר): 90.2,'};
const layers={527:[addr],524:[{ms_gush:123,ms_chelka:5,ms_shetach_rashum:400,ms_shetach:399}],513:[{id_binyan:42,ms_komot:4,year:1972}],772:[permit]};
const read=(overrides={})=>async url=>{
 const id=new URL(url).pathname.split('/').at(-2),rows=({...layers,...overrides})[id]||[];
 if(rows==='fail')throw Error('offline');
 return {features:rows.map(attributes=>({attributes}))};
};
test('Only the address leaves the card. City alias, plot and proposed units stay distinct',async()=>{
 const urls=[];
 const x=await city.lookup({...p,city:'תל אביב יפו'},async url=>{urls.push(url);return read()(url)});
 assert.equal(urls.length,11);assert.ok(urls.every(u=>!decodeURIComponent(u).includes(p.terms)));
 const f=x.findings;
 assert.equal(f.plot.value,'400');assert.equal(f.oldFloors.value,'4');assert.equal(f.total.value,'19');assert.equal(f.total.confirmed,false);
 assert.equal(f.buildingFile.value,'00012345');assert.equal(f.demolition.value,'90.2');
 for(const k of ['main','service','people','old','returns'])assert.equal(f[k],undefined);
 assert.equal(await city.lookup({...p,city:'עיר אחרת'},read()),null);
});
test('Stop on ambiguous address, conflicting parcel or suffix. Do not attribute neighboring permits',async()=>{
 assert.equal((await city.lookup(p,read({527:[addr,addr]}))).state,'ambiguous');
 assert.equal((await city.lookup({...p,house:'1א'},read())).state,'address');
 assert.equal((await city.lookup({...p,block:44},read())).state,'conflict');
 assert.equal((await city.lookup(p,read({524:[{ms_gush:123,ms_chelka:9}]}))).state,'conflict');
 for(const list of [[{...permit,addresses:'בדיקה 11'}],[{...permit,building_num:5}],[permit,{...permit,permission_num:291}]]){
  const x=await city.lookup(p,read({772:list}));assert.equal(x.findings.permitUnits,undefined);
 }
});
test('Partial outage keeps other findings. Conflicting inputs never become verified assumptions',async()=>{
 const x=await city.lookup(p,read({513:'fail'}));assert.equal(x.failed.length,1);
 const q={...p,block:'123',parcel:'5',intake:{total:'25'}};
 q.survey={location:{...q},municipal:x};
 assert.equal(E.rows({p:q}).total.conflict,true);assert.equal(E.prefill(q,{}).total,undefined);
 assert.equal(E.current({...q,house:'2'}),undefined);
});
test('National gazetteer uses a single matched address and never equates apartments and residents',async()=>{
 const q={...p,block:'123',parcel:'5'};
 const addr={street:'בדיקה',house:1};
 const run=addresses=>archive.lookup(q,[0],async url=>{
  if(url.includes('/layer/'))throw Error('offline');
  return JSON.stringify({count:1,data:[{identity:{gush:123,gush_suffix:0,helka:5,settlement:{name:'תל אביב -יפו'},addresses},
    parcel_key:'123-0-5',sources:{gazetteer:{fields:{n_dwellings:8,n_assets:12}}}}]});
 });
 const v=await run([addr]);assert.equal(v.findings.old.value,'8');assert.equal(v.findings.people,undefined);
 assert.equal((await run([addr,addr])).findings.old,undefined);assert.equal((await run([{...addr,house:2}])).findings.old,undefined);
});
