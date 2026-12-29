'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {anonymousData,isPublicCode}=require('./public/original/js/estate-tools.js');
const C=require('./public/original/js/estate-core.js');
const D=require('./public/original/js/estate-catalog.js');
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const secret='SYNTHETIC_PRIVATE_MARKER';
const base={id,kind:'asset',archived:false,reference_code:'RE1234',title:secret,payload:{type:'retail',subtype:'shop',deal:'full',offered:true,city:secret,street:secret,house:secret,block:secret,parcel:secret,ownerName:secret,contact:secret,terms:secret,notes:secret,source:secret,url:'https://invalid.example/'+secret,photo:'data:image/png;base64,'+secret,buildStage:'existing',planStage:'approved',permitStage:'issued'}};
const translate=(he,en)=>en, L=k=>D.dictionary[k]?.[1]||k;
const data=(a=base,ev=[])=>anonymousData({a,ev,t:translate,L,C});
const fact=(v,over={})=>({id:other,kind:'evidence',archived:false,asset_id:id,title:secret,payload:{metric:'siteArea',value:v,source:secret,asof:'2025-01-01',checked:true,grade:'verified',...over}});
test('only sanctioned code and public vocabulary/band, no card PII',()=>{
 const value=data(base,[fact('123.45')]), text=JSON.stringify(value);
 assert.equal(value.code,'RE1234'); assert.equal(value.metrics[0][1],'100 to 150');
 for(const x of [secret,'123.45','https://','base64','aaaaaaaa','2025-01-01'])assert.ok(!text.includes(x),x);
});
test('invalid/archived/non-asset code fails closed before rendering',()=>{
 for(const code of ['RE1234\n','RE1234 ', 'RE12','RE1234567890123','RE1234<script>','MATRIX-DEADBEEF',null,1234, ['RE1234']]) {
  assert.equal(isPublicCode(code),false); assert.throws(()=>data({...base,reference_code:code}));
 }
 assert.throws(()=>data({...base,archived:true}));assert.throws(()=>data({...base,kind:'investor'}));assert.throws(()=>data({...base,payload:null}));
});
test('malicious fields and unknown enum values never leak or become labels',()=>{
 const calls=[];const value=anonymousData({a:{...base,payload:{type:secret,subtype:secret,deal:secret,buildStage:secret,planStage:secret,permitStage:secret,offered:true}},ev:[],t:translate,L:k=>{calls.push(k);return k},C});
 assert.deepEqual(calls,[]); assert.ok(!JSON.stringify(value).includes(secret));
});
test('no pending, estimated, unverified, invalid or duplicate metrics',()=>{
 for(const row of [fact(123,{grade:'pending'}),fact(123,{grade:'estimate'}),fact(123,{checked:false}),fact(123,{source:null}),fact(123,{asof:secret}),fact(123,{asof:'9999-12-31'}),fact(secret),fact(123,{value:{toString:()=>secret}}),{...fact(123),asset_id:other},{...fact(123),archived:true}]) assert.equal(data(base,[row]).metrics.length,0);
 assert.equal(data(base,[fact(123),fact(124)]).metrics.length,0);
});
test('real browser anonymous PDF (optional offline Chromium): canvas and metadata safe',{skip:!process.env.MATRIX_ANON_CHROMIUM},async t=>{
 const {chromium}=require('playwright');
 const browser=await chromium.launch({executablePath:process.env.MATRIX_ANON_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({acceptDownloads:true});await page.route(/^https?:/,route=>route.abort());
  await page.setContent('<!doctype html><html><body><main></main></body></html>');
  for(const p of ['estate-core','estate-catalog','estate-tools'])await page.addScriptTag({path:require('node:path').join(__dirname,'public/original/js/',p+'.js')});
  const result=await page.evaluate(({base,fact,secret})=>{
   const captured=[];let imgs=0;
   const old=CanvasRenderingContext2D.prototype.fillText,draw=CanvasRenderingContext2D.prototype.drawImage;
   CanvasRenderingContext2D.prototype.fillText=function(v,...rest){captured.push(String(v));return old.call(this,v,...rest)};
   CanvasRenderingContext2D.prototype.drawImage=function(...rest){imgs++;return draw.apply(this,rest)};
   window.EstateTools.report({root:document.querySelector('main'),lang:'en',t:(he,en)=>en,L:k=>window.EstateCatalog.dictionary[k]?.[1]||k,C:window.EstateCore,a:base,ev:[fact]});
   const a=document.querySelector('dialog a');
   return fetch(a.href).then(r=>r.arrayBuffer()).then(b=>({captured,imgs,name:a.download,html:document.querySelector('dialog').innerHTML,pdf:Array.from(new Uint8Array(b))}));
  },{base,fact:fact('123.45'),secret});
  const pdf=Buffer.from(result.pdf).toString('latin1');
  assert.equal(result.name,'RE1234.pdf');assert.equal(result.imgs,0);assert.ok(result.captured.includes('RE1234'));assert.ok(result.captured.includes('100 to 150'));assert.ok(result.captured.includes('MATRIX'));
  for(const x of [secret,'123.45','invalid.example','2025-01-01']) assert.ok(!JSON.stringify({canvas:result.captured,html:result.html}).includes(x),x);
  assert.ok(pdf.startsWith('%PDF-1.4'));assert.ok(pdf.includes('/Subtype /Image'));
  assert.ok(!pdf.includes('/Annots'));assert.ok(!pdf.includes('/URI'));assert.ok(!pdf.includes('/Metadata'));assert.ok(!pdf.includes(secret));
 } finally {await browser.close()}
});

// Exercise the actual report painter and exporter with a minimal DOM/canvas harness.
test('report painter/export only uses safe canvas strings and a code-only filename',async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const captured=[],nodes={a:{},button:{},canvas:{}},ctx=new Proxy({},{
  get:(target,k)=>k==='fillText'?(v)=>captured.push(String(v)):()=>{},
  set:()=>true
 });
 Object.assign(nodes.canvas,{getContext:()=>ctx,toDataURL:()=> 'data:image/jpeg;base64,/9j/2Q=='});
 const dialog={querySelector:k=>nodes[k],showModal(){this.open=true},remove(){},isConnected:true};
 let blob,appended=false;
 const sandbox={window:{},Blob,Uint8Array,atob,URL:{createObjectURL:b=>(blob=b,'blob:synthetic'),revokeObjectURL:()=>{}},MutationObserver:class{observe(){} disconnect(){}},navigator:{},document:{createElement:()=>dialog}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'public/original/js/estate-tools.js'),'utf8'),sandbox);
 sandbox.window.EstateTools.report({root:{append:()=>{appended=true}},lang:'en',t:translate,L,C,a:base,ev:[fact('123.45')]});
 assert.ok(appended&&dialog.open);assert.ok(captured.includes('RE1234'));assert.ok(captured.includes('100 to 150'));assert.ok(captured.includes('MATRIX'));
 for(const x of [secret,'123.45','invalid.example','2025-01-01'])assert.ok(!JSON.stringify({captured,html:dialog.innerHTML}).includes(x),x);
 assert.match(dialog.innerHTML,/download="RE1234.pdf"/);
 const pdf=Buffer.from(await blob.arrayBuffer()).toString('latin1');assert.ok(pdf.startsWith('%PDF-1.4'));assert.ok(pdf.includes('/Subtype /Image'));
 for(const x of ['/Annots','/URI','/Metadata',secret])assert.ok(!pdf.includes(x),x);
});
