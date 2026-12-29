'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test'),I=require('./integrations.cjs'),R=require('./public/original/js/estate-research.js');
const id='00000000-0000-4000-8000-000000000001';
const a={id,kind:'asset',rev:4,payload:{market:'IL',city:'רחובות',street:'רחוב דוגמה',house:'7',block:'101',parcel:'2',ownerName:'PRIVATE_OWNER',ownerPhone:'PRIVATE_PHONE'}};
const admin={id,role:'admin'};
const cad={GUSH_NUM:101,PARCEL:2,GUSH_SUFFI:0,LOCALITY_N:'רחובות',LEGAL_AREA:200};
const p={x:34.8,y:31.9};
const candidate={score:99,attributes:{Country:'ISR',Addr_type:'PointAddress',City:'רחובות',StName:'רחוב דוגמה',AddNum:'7'},location:p};
const response=x=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json'}});
const dbFor=asset=>async()=>({rows:[{payload:asset}]});
function fixture(override={}){
 const calls=[];
 const fetcher=async(url,init)=>{
  calls.push({url:new URL(url),init});
  assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit');
  assert.equal(init.method,'GET');assert.ok(init.signal);assert.equal(init.headers.Authorization,undefined);
  assert.doesNotMatch(String(url),/PRIVATE_OWNER|PRIVATE_PHONE/);
  if(String(url).startsWith(R.locator))return response({candidates:override.candidates||[candidate]});
  if(new URL(url).href.startsWith(new URL(R.parcels).href))return response(override.cad||{features:[{attributes:cad,geometry:{rings:[[[34.8,31.9],[34.81,31.9],[34.81,31.91],[34.8,31.91],[34.8,31.9]]]}}]});
  return response(override.plan||{features:[{attributes:{pl_number:'101-222',pl_name:'תוכנית בדיקה',MT_Heb:'רחובות',private:'DO_NOT_RETURN'}}]});
 };
 return {fetcher,calls};
}
test('saved asset only, admin role, exact same-address and parcel, private fields not sent',async()=>{
 const {fetcher,calls}=fixture(),out=await I.researchAddress(dbFor(a),admin,id,{revision:4,basis:'auto'},fetcher);
 assert.equal(out.state,'review');assert.deepEqual([out.cad.block,out.cad.parcel,out.cad.suffix],[101,2,0]);assert.equal(out.revision,4);
 assert.equal(calls.length,7);assert.equal(calls[0].url.searchParams.get('SingleLine'),'רחוב דוגמה 7, רחובות');
 assert.doesNotMatch(JSON.stringify(out),/PRIVATE|DO_NOT_RETURN/);
 await assert.rejects(()=>I.researchAddress(dbFor(a),{role:'member'},id,{revision:4},fetcher),{status:403});
 await assert.rejects(()=>I.researchAddress(dbFor(a),admin,id,{revision:4,street:'arbitrary'},fetcher),{status:400});
 await assert.rejects(()=>I.researchAddress(dbFor({...a,archived:true}),admin,id,{revision:4},fetcher),{status:404});
});
test('foreign/stale do not fetch; stale after source lookup rejected',async()=>{
 const {fetcher,calls}=fixture();
 assert.equal((await I.researchAddress(dbFor({...a,payload:{...a.payload,market:'CY'}}),admin,id,{revision:4},fetcher)).state,'foreign');
 await assert.rejects(()=>I.researchAddress(dbFor(a),admin,id,{revision:3},fetcher),{status:409});assert.equal(calls.length,0);
 let n=0;await assert.rejects(()=>I.researchAddress(async()=>({rows:[{payload:{...a,rev:++n===1?4:5}}]}),admin,id,{revision:4},fetcher),{status:409});
});
test('conflicting city, suffix, stored parcel, duplicate features, duplicate geocodes and malformed sources never produce verified data',async()=>{
 for(const [setup,expected] of [
 [{cad:{features:[{attributes:{...cad,LOCALITY_N:'נס ציונה'}}]}},'conflict'],
 [{cad:{features:[{attributes:{...cad,GUSH_SUFFI:1}}]}},'conflict'],
 [{cad:{features:[{attributes:{...cad,PARCEL:9}}]}},'conflict'],
 [{cad:{features:[{attributes:cad},{attributes:cad}]}},'ambiguous'],
 [{candidates:[candidate,candidate]},'ambiguous'],
 [{cad:{foo:[]}},'unavailable'],
 [{cad:{features:[{attributes:{...cad,GUSH_SUFFI:null}}]}},'conflict'],
 ]){const {fetcher}=fixture(setup),out=await I.researchAddress(dbFor(a),admin,id,{revision:4},fetcher);assert.equal(out.state,expected);assert.equal(out.cad,undefined)}
});
test('address and parcel basis use stored fields, no guessed reverse address; partial plans are marked',async()=>{
 const {fetcher}=fixture({plan:{features:[null]}});let out=await I.researchAddress(dbFor({...a,payload:{...a.payload,street:'',house:''}}),admin,id,{revision:4,basis:'parcel'},fetcher);
 assert.equal(out.state,'review');assert.equal(out.address,undefined);assert.equal(out.issues.length,4);
 out=await I.researchAddress(dbFor({...a,payload:{...a.payload,block:'',parcel:''}}),admin,id,{revision:4,basis:'address'},fetcher);assert.equal(out.state,'review');assert.equal(out.cad.block,101);
});
test('transport exact allowlist, deny arbitrary host/path/query/credentials and redirects, cap and shape',async()=>{
 let n=0;const transport=I.researchTransport(async()=>{n++;return response({features:[]})});
 for(const x of ['http://geocode.arcgis.com/x','https://geocode.arcgis.com.evil.test/','https://evil.test/'+R.locator,R.locator+'?x=1',R.locator+'#x',R.locator.replace('https://','https://user:pass@'),R.parcels+'/deleteFeatures'])await assert.rejects(()=>transport(x,{}));
 await assert.rejects(()=>transport(R.locator,{url:'https://evil.test'}));assert.equal(n,0);
 await transport(R.locator,{});assert.equal(n,1);
 for(const res of [new Response('',{status:302,headers:{location:'https://evil.test'}}),new Response('bad',{headers:{'content-type':'application/json'}}),new Response('{}',{headers:{'content-type':'text/html'}}),new Response('x'.repeat(2500001),{headers:{'content-type':'application/json'}}),response([]),response({error:{code:500}})])await assert.rejects(()=>I.researchTransport(async()=>res)(R.locator,{}));
});

test('HTTP route is session/admin guarded and browsers call only same-origin saved-property adapter',()=>{const fs=require('node:fs'),server=fs.readFileSync(require.resolve('./server.cjs'),'utf8');assert.ok(server.indexOf('const user=await requireUser(req)')<server.indexOf('const addressResearchRoute'));assert.match(server,/if\(addressResearchRoute&&m==='POST'\)\{admin\(user\)/);for(const name of ['estate.js','estate-workspace.js','estate-authorities.js'])assert.doesNotMatch(fs.readFileSync('public/original/js/'+name,'utf8'),/EstateResearch\.research|R\.research\(a\.payload/);const client=fs.readFileSync('public/original/js/estate-research.js','utf8');assert.match(client,/fetch\("\/api\/estate\//);assert.match(client,/root\.EstateResearch = \{ saved \}/);assert.doesNotMatch(fs.readFileSync('public/original/js/estate-workspace.js','utf8'),/el\(a,'iframe'\)/)});

const fallbackAsset={...a,payload:{...a.payload,block:'',parcel:'',buildingFile:'9001'}};
const stored={asset_id:id,inputs:Object.fromEntries(['market','city','street','house'].map(k=>[k,fallbackAsset.payload[k]])),summary:{block:'101',parcel:'2',buildingFile:'9001'}};
const app={id:'1234',file:'9001',url:'https://handasi.complot.co.il/magicscripts/mgrqispi.dll?appname=cixpa&prgname=GetBakashaFile&siteid=99&b=1234&arguments=siteid,b'};
const municipal={label:'ועדה מקומית · תיקי בניין ובקשות',state:'partial',changedParcels:false,applications:[app]};
const verified={block:101,parcel:2,city:'רחובות',site:'99',rows:[municipal]};
const dbFallback=(asset=fallbackAsset,legacy=stored,after=asset)=>{
 let n=0;return async(sql,params)=>{
  if(params?.[0]==='estate_authority_sources')return {rows:legacy?[{payload:legacy}]:[]};
  return {rows:[{payload:++n===1?asset:after}]};
 };
};
test('no-exact-address fallback requires matching saved authority, live by-id parcel and independent municipal application; no address guess or write',async()=>{
 const {fetcher,calls}=fixture({candidates:[]});
 let inspected=0;
 const out=await I.researchAddress(dbFallback(),admin,id,{revision:4},fetcher,async(c,read,location)=>{
  inspected++;assert.deepEqual(c,{block:101,parcel:2,city:'רחובות'});
  assert.deepEqual(location,{street:'רחוב דוגמה',house:'7'});assert.equal(read,undefined);return verified;
 });
 assert.equal(inspected,1);assert.equal(out.state,'review');assert.equal(out.source,'cadastral_municipal_exact_address_review');
 assert.equal(out.cad.byId,true);assert.equal(out.address,undefined);assert.equal(out.identityEvidence.buildingFile,'9001');assert.equal(out.identityEvidence.request,'1234');assert.match(out.sourceLabel,/לא נקודת כתובת/);
 assert.equal(calls.filter(x=>String(x.url).startsWith(R.locator)).length,1);
 assert.ok(calls.some(x=>x.url.searchParams.get('where')==='GUSH_NUM=101 AND PARCEL=2'));
 assert.equal(fallbackAsset.payload.block,'');assert.equal(fallbackAsset.payload.parcel,'');
});
test('fallback blocked by saved mismatch, missing evidence, wrong parcel/city, wrong building file or failed municipal inspection',async()=>{
 for(const [asset,legacy,inspection,state] of [
 [fallbackAsset,{...stored,inputs:{...stored.inputs,house:'8'}},verified,'address'],
 [fallbackAsset,{...stored,asset_id:'00000000-0000-4000-8000-000000000002'},verified,'address'],
 [{...fallbackAsset,payload:{...fallbackAsset.payload,buildingFile:'9002'}},stored,verified,'conflict'],
 [fallbackAsset,stored,{...verified,parcel:9},'conflict'],
 [fallbackAsset,stored,{...verified,city:'נס ציונה'},'conflict'],
 [fallbackAsset,stored,{...verified,rows:[{...municipal,applications:[]}]},'address'],
 [fallbackAsset,stored,{...verified,rows:[{...municipal,applications:[{...app,file:'9002'}]}]},'address'],
 [fallbackAsset,stored,{...verified,rows:[{...municipal,applications:[{...app,url:'https://evil.test/'}]}]},'address'],
 [fallbackAsset,stored,Error('unavailable'),'address'],
 [fallbackAsset,stored,Error('identity'),'conflict'],
 ]){const {fetcher}=fixture({candidates:[]});const out=await I.researchAddress(dbFallback(asset,legacy),admin,id,{revision:4},fetcher,async()=>{if(inspection instanceof Error)throw inspection;return inspection});assert.equal(out.state,state);assert.equal(out.identityEvidence,undefined);assert.equal(out.cad,undefined)}
});
test('geocode ambiguity or cadastral conflict never calls municipal fallback; stale after fallback rejected',async()=>{
 let n=0;
 for(const setup of [{candidates:[candidate,candidate]},{cad:{features:[{attributes:{...cad,GUSH_SUFFI:1}}]}}]){
  const {fetcher}=fixture(setup);const out=await I.researchAddress(dbFallback(),admin,id,{revision:4},fetcher,async()=>{n++;return verified});assert.ok(['ambiguous','conflict'].includes(out.state));
 }
 assert.equal(n,0);
 const {fetcher}=fixture({candidates:[]});
 await assert.rejects(()=>I.researchAddress(dbFallback(fallbackAsset,stored,{...fallbackAsset,rev:5}),admin,id,{revision:4},fetcher,async()=>verified),{status:409});
});
