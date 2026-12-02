import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire,stripTypeScriptTypes} from 'node:module';
import {combineExtractions,stableHashInput,numeric} from '../supabase/functions/business-card-brief/lib.js';
const require=createRequire(import.meta.url);
const card=require('../js/smart-business-card.js');
const read=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('businesses.html');

test('five main sections preserve older links and include an independent business brief',()=>{
  const defs=html.slice(html.indexOf('const TAB_DEFS = ['),html.indexOf('const FALLBACK_ID',html.indexOf('const TAB_DEFS = [')));
  assert.equal((defs.match(/\{id:/g)||[]).length,5);
  for(const id of ['brief','details','meetings','files','access'])assert.ok(defs.includes("id:'"+id+"'"));
  assert.equal(card.aliases.summaries,'files');assert.equal(card.aliases.finance,'details');assert.equal(card.aliases.notes,'meetings');assert.equal(card.aliases.matches,'access');
});

test('per-year sources keep zero and negative profit and expose conflicting values',()=>{
  const data=combineExtractions([{financial_years:[{year:2025,period:'full',revenue:0,operating_profit:-500,net_profit:0,source:'דוח א'}]},{financial_years:[{year:2025,period:'full',revenue:100,operating_profit:-500,source:'דוח ב'},{year:2025,period:'partial',revenue:40,source:'דוח חלקי'}]}]);
  assert.equal(data.financial_years.length,2);
  const full=data.financial_years.find(r=>r.period==='full');assert.equal(full.revenue,null);assert.deepEqual(full.conflicts,['revenue']);assert.equal(full.operating_profit,-500);assert.equal(full.net_profit,0);assert.equal(full.sources.revenue.length,2);
  assert.equal(numeric(''),null);assert.equal(numeric(0),0);
});

test('manual year records do not merge partial-year figures into a full year',()=>{
  const rows=card.resolveYears([{year:2025,period:'full',revenue:300,source:'הזנה בכרטיס'}],[{year:2025,period:'full',revenue:200},{year:2025,period:'partial',revenue:50}]);
  assert.equal(rows.length,2);assert.equal(rows.find(r=>r.period==='full').revenue,300);assert.equal(rows.find(r=>r.period==='partial').revenue,50);
});

test('source version follows price, year data and notes, not unrelated distribution switches',()=>{
  const b={id:'one',asking_price:100,notes:'שיחה',public_listing_active:false};
  const before=stableHashInput(b,{notes:[]});
  assert.equal(before,stableHashInput({...b,public_listing_active:true,updated_at:'new',version:10},{notes:[]}));
  assert.notEqual(before,stableHashInput({...b,asking_price:80},{notes:[]}));
  assert.notEqual(before,stableHashInput(b,{notes:[{id:'new'}]}));
});

test('both distribution screens use one renderer and one save operation',()=>{
  const distribution=read('js/business-distribution.js');
  assert.match(distribution,/async mount\(host, id\)/);assert.match(distribution,/renderRow\(item\)/);
  assert.match(distribution,/async saveEmbedded\(id\)[\s\S]*?await saveRow\(row\)/);
  assert.match(distribution,/if \(embedded.get\(id\)\?\.isConnected\) await refreshRow\(id\)/);
  assert.ok(html.includes('BSDBusinessDistribution.saveEmbedded(bizId)'));
});

test('new card preserves the original image upload handlers and PDF creation pipeline',()=>{
  for(const id of ['bsdPublicPhotoGallery','bsdPublicPhotoFiles','bsdPublicPhotoApproved','bsdPublicPhotoStatus','saleFileModuleBox','bizFilesList','anon_summary','notes','short_description'])assert.ok(html.includes('id="'+id+'"'),id);
  assert.match(html,/bsdUploadPublicSiteImage\('\$\{biz.id\}',this\)/);
  assert.match(html,/generateAndSaveSummaryPdf\(/);assert.match(html,/BSDSmartCard\?\.downloadLatestSummaryPdf\(bizId, documentType\)/);
  assert.match(read('js/smart-business-card.js'),/fold.append\(gallery\)/);
});

test('all source reads are scoped to this business and the linked seller with private access',()=>{
  const edge=read('supabase/functions/business-card-brief/index.ts');
  assert.match(edge,/has_full_business_access/);assert.match(edge,/access.data!==true/);assert.match(edge,/profile\?\.status!=='active'/);
  assert.match(edge,/global:\{headers:\{Authorization:auth\}\}/);
  assert.match(edge,/eq\('business_id',b.id\)/);assert.match(edge,/eq\('record_id',seller\)/);assert.match(edge,/range\(n,n\+199\)/);
  assert.match(edge,/check.sourceHash!==collected.sourceHash/);
  const anon=read('supabase/functions/generate-anonymous-card/index.ts');assert.ok(!anon.includes('.limit(5)'));assert.match(anon,/business_card_briefs/);
});

test('AI guidance remains subordinate to anonymity and available evidence',()=>{
  const code=stripTypeScriptTypes(read('supabase/functions/generate-anonymous-card/lib.ts')).replace(/export /g,'');const ctx=vm.createContext({});vm.runInContext(code,ctx);
  const input=ctx.buildAnonInput({internal_name:'חברה סודית',short_description:'חברה לשירותים'}, {guidance:'להדגיש ניסיון. שם העסק חברה סודית'});
  assert.ok(!input.guidance.includes('חברה סודית'));
  const prompt=ctx.buildAnonPrompts(input);assert.ok(prompt.userPrompt.includes('להדגיש ניסיון'));assert.ok(prompt.userPrompt.includes('הדגשים אינם מקור לעובדות חדשות'));
});
