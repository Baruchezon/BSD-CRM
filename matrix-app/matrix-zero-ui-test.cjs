'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const vm=require('node:vm');
let chromium;try{({chromium}=require('playwright'))}catch{}
const browserPath=process.env.MATRIX_TEST_CHROMIUM||'/usr/lib/chromium/chromium';
const available=!!chromium&&fs.existsSync(browserPath);
const Z=require('./engines/zero.cjs');
const root='public/original/js/';
const id='synthetic-fixture';
const fresh=mode=>({mode,data:{},mix:[{kind:'owner',label:'נתוני דוגמה בלבד',count:'1',area:'80',outside:'0',existingArea:'60',source:'אסמכתא סינתטית'}],costs:{},sources:{},flow:[]});
const a={id,rev:1,type:'renewal',subtype:'strengthen',market:'IL',currency:'ILS',title:'בדיקה סינתטית בלבד'};
const groups={strengthen:Z.rowsFor('strengthen'),renewal:Z.rowsFor('renewal'),new_build:Z.rowsFor('new_build')};
function example(){
 return {asset:a,model:fresh('strengthen'),history:[],modeDefaults:{strengthen:fresh('strengthen')},sourceSummary:{fileCount:0},sourceFacts:[],origin:{},fields:Z.fields,groups,pilotModes:true};
}
test('actual browser · professional strength classification, manual financing and no legacy fallback',{skip:!available?'Chromium binary unavailable; run with MATRIX_TEST_CHROMIUM on a browser-ready host':false},async t=>{
 let latest,professionalAvailable=false;
 const server=http.createServer(async(req,res)=>{
  if(req.url==='/api/zero/assets')return res.end(JSON.stringify([a]));
  if(req.url==='/api/estate/'+id+'/zero')return res.end(JSON.stringify({...example(),professionalAvailable}));
  if(req.url.endsWith('/calculate')){let body='';for await(const chunk of req)body+=chunk;latest=JSON.parse(body).model;return res.end(JSON.stringify({ready:false,errors:['בדיקה סינתטית בלבד'],lines:[]}))}
  if(req.url.startsWith('/original/js/')){const key=req.url.split('/').pop();if(!['matrix-zero.js','matrix-professional-zero.js','matrix-zero.css'].includes(key)){res.statusCode=404;return res.end()}res.setHeader('Content-Type',key.endsWith('.css')?'text/css':'text/javascript');return res.end(fs.readFileSync(root+key))}
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html dir="rtl"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#111;color:white"><main id="matrixZeroPanel"></main><script type="module">import {mount} from "/original/js/matrix-zero.js";mount(document.querySelector("main"),"'+id+'")</script>');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const browser=await chromium.launch({executablePath:browserPath,args:['--no-sandbox'],headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});page.on('dialog',d=>d.accept());const url='http://127.0.0.1:'+server.address().port;
 await page.goto(url);await page.getByText(/מנוע דוח אפס מקצועי אינו זמין/).waitFor();assert.equal(await page.getByRole('button',{name:'חישוב ובדיקת נתונים',exact:true}).count(),0);
 professionalAvailable=true;await page.reload();await page.getByRole('button',{name:'פתיחת בדיקת כדאיות חדשה'}).click();
 await page.getByLabel('סוג הפרויקט לאחר תחקיר').selectOption('strengthen_with_retained');
 await page.getByLabel('יום בסיס המחקר').fill('2026-12-29');
 await page.getByLabel('אזור השוואה').fill('אזור סינתטי');
 await page.getByLabel('נימוק סיווג לאחר בדיקה').fill('בדיקה סינתטית בלבד');
 await page.getByRole('button',{name:'2 · תכנון ותמהיל מכר'}).click();
 await page.getByLabel('ליבה קיימת נשמרת',{exact:true}).fill('15');
 await page.getByLabel('מרתף קיים נשמר',{exact:true}).fill('0');
 await page.getByLabel('בסיס תקרה',{exact:true}).selectOption('total_including_retained');
 await page.getByRole('button',{name:'4 · מימון ותזרים'}).click();
 await page.getByLabel('מסגרת אשראי',{exact:true}).fill('1234');
 await page.getByLabel('ריבית שנתית %',{exact:true}).fill('2');
 await page.getByRole('button',{name:'5 · חישוב וארבעה מסמכים'}).click();
 await page.getByRole('button',{name:'חישוב ובדיקת נתונים'}).click();
 await page.getByText('נדרשת השלמת נתונים',{exact:true}).waitFor();
 assert.equal(latest.mode,'strengthen');assert.equal(latest.data.retainedCore,'15');assert.equal(latest.professional.schema,'professional-v1');assert.equal(latest.professional.financeForecast.terms.facilityLimit,'1234');assert.equal(latest.professional.financeForecast.terms.annualInterestPct,'2');assert.equal(latest.professional.financeForecast.costExcludesFinance,false);
 const dimensions=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
 assert.ok(dimensions.scroll<=dimensions.width+2,JSON.stringify(dimensions));
 assert.equal(await page.getByRole('button',{name:'צור סט דוח אפס · ארבעה מסמכים'}).isDisabled(),true);
});

test('UI chooses strengthening only for matching type and pilot permission, and financing controls do not preselect costs',()=>{
 const element=tag=>({tag,children:[],append(e){this.children.push(e)},value:''});
 const ctx={document:{createElement:element}};vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(root+'matrix-zero.js','utf8').replace("import {mountProfessional,roleLinks,professionalPaths} from './matrix-professional-zero.js';\n",'').replace('export async function mount','async function mount'),ctx);
 assert.deepEqual(Object.keys(ctx.modesFor(a,example())),['strengthen']);
 assert.deepEqual(Object.keys(ctx.modesFor(a,{...example(),pilotModes:false})),[]);
 assert.deepEqual(Object.keys(ctx.modesFor({...a,subtype:'evacuation'},example())),['renewal']);
 const model={data:{}},dom=element('div');ctx.financeCostControls(dom,model,groups.strengthen,()=>{});
 const fields=dom.children[0].children.filter(e=>e.tag==='label');
 assert.ok(fields.length>20);assert.ok(fields.every(f=>f.children[0].checked===false));
 const legal=fields.find(f=>f.children[1].textContent==='משפטי יזם');
 legal.children[0].checked=true;legal.children[0].onchange();legal.children[0].onchange();
 assert.deepEqual(Array.from(model.financeCostKeys),['legal']);
 legal.children[0].checked=false;legal.children[0].onchange();assert.equal(model.financeCostKeys.length,0);
 const s=fs.readFileSync(root+'matrix-zero.js','utf8'),css=fs.readFileSync(root+'matrix-zero.css','utf8');
 for(const text of ['retainedCore','retainedBelow','strengthPlanningScope','existingArea','selected_rates','securityBase','marketingRevenueBasis'])assert.ok(s.includes(text),text);
 assert.match(css,/\.mz-edit-table \.mz-field span\{position:static/);assert.match(css,/@media\(max-width:1000px\)/);
});
test('full and short report links read the identical saved version and require server-advertised availability',()=>{
 const element=tag=>({tag,children:[],append(e){this.children.push(e)}});
 const ctx={document:{createElement:element}};vm.createContext(ctx);
 const s=fs.readFileSync(root+'matrix-zero.js','utf8');
 vm.runInContext(s.replace("import {mountProfessional,roleLinks,professionalPaths} from './matrix-professional-zero.js';\n",'').replace('export async function mount','async function mount'),ctx);
 const parent=element('div'),url='/api/estate/fixture/zero/version-one';
 const both=ctx.reportViews(parent,url,true);
 assert.equal(both.children.filter(x=>x.tag==='a').length,2);assert.match(both.children.find(x=>x.tag==='p').textContent,/PDF מוכן להורדה טרם זמין/);
 assert.equal(both.children[0].href,url);
 assert.equal(both.children[1].href,url+'?view=short');
 assert.equal(ctx.reportViews(parent,url,false).children.filter(x=>x.tag==='a').length,1);
 assert.match(s,/h\.has_short===true/);
 assert.match(s,/r\.variants\?\.includes\('short'\)===true/);
 assert.match(s,/if\(!allowed\('zero_view'\)\)return/);
 const member=fs.readFileSync(root+'matrix-member.js','utf8');assert.match(member,/if\(x\.has_short===true\)link/);
 const estate=fs.readFileSync(root+'estate.js','utf8');assert.match(estate,/zero: t\("דוח אפס"/);
 const nav=estate.slice(estate.indexOf('const nav ='),estate.indexOf('root.innerHTML =',estate.indexOf('const nav =')));
 assert.match(nav,/visibleMenu.includes\("zero"\)\?\["zero"\]/);
 assert.doesNotMatch(nav,/\["check","report","zero"/);
});

test('purchase defaults are explicit editable temporary zero, never capital gains, existing values preserved',()=>{
 const ctx={document:{}};vm.createContext(ctx);vm.runInContext(fs.readFileSync(root+'matrix-zero.js','utf8').replace("import {mountProfessional,roleLinks,professionalPaths} from './matrix-professional-zero.js';\n",'').replace('export async function mount','async function mount'),ctx);
 const model={mode:'new_build',costs:{land:{qty:'1',rate:''},gain:{qty:'',rate:''},broker:{qty:'',rate:'',autoBasis:'landValue'},purchase:{qty:'200',rate:'',autoBasis:'landValue'}}};
 ctx.applyAcquisitionDefaults(model);
 assert.equal(model.costs.land.rate,'0');assert.equal(model.costs.land.qty,'1');assert.equal(model.costs.land.defaultAssumption,'purchase_cost_not_included');assert.equal(model.costs.gain.rate,'');
 assert.equal(model.costs.broker.rate,'0');assert.equal(model.costs.broker.qty,'0');assert.equal(model.costs.broker.defaultAssumption,'purchase_brokerage_default_zero');assert.equal(model.costs.broker.autoBasis,undefined);
 assert.equal(model.costs.purchase.rate,'0');assert.equal(model.costs.purchase.qty,'200');assert.equal(model.costs.purchase.defaultAssumption,'purchase_tax_not_included');assert.match(model.costs.purchase.source,/מס רכישה לא נלקח בחשבון/);
 const explicit={mode:'renewal',costs:{land:{qty:'1',rate:'2500000',source:'הסכם'},purchase:{qty:'1000',rate:'0',source:'אסמכתא'},broker:{qty:'200',rate:'2',source:'הסכם'},better:{qty:'0',rate:'0',source:'אסמכתא'}}},prior=JSON.stringify(explicit);
 ctx.applyAcquisitionDefaults(explicit);assert.equal(JSON.stringify(explicit),prior);
 const income={mode:'income',costs:{}};ctx.applyAcquisitionDefaults(income);assert.equal(Object.keys(income.costs).length,0);
 assert.equal(model.costs.better.rate,'0');assert.equal(model.costs.better.qty,'1');assert.equal(model.costs.better.calculation,'fixed');assert.equal(model.costs.better.defaultAssumption,'betterment_levy_not_included');
 const historical={mode:'renewal',costs:{better:{qty:'1000000',rate:'12.5',source:'synthetic'}}},original=JSON.stringify(historical.costs.better);ctx.applyAcquisitionDefaults(historical);assert.equal(JSON.stringify(historical.costs.better),original);
 const s=fs.readFileSync(root+'matrix-zero.js','utf8');assert.match(s,/סכום היטל השבחה בש״ח/);assert.match(s,/סכום כולל · אין צורך בבסיס או שיעור/);
});
test('required errors navigate exact land rate, mix row and source; valid zero not flagged',()=>{
 const ctx={document:{}};vm.createContext(ctx);vm.runInContext(fs.readFileSync(root+'matrix-zero.js','utf8').replace("import {mountProfessional,roleLinks,professionalPaths} from './matrix-professional-zero.js';\n",'').replace('export async function mount','async function mount'),ctx);
 const f=(value,numeric=true)=>({value,dataset:{mzNumeric:String(numeric)},validity:{valid:true}});
 const land=f(''),landQty=f('1'),zero=f('0'),qty=f(''),kind=f('sale',false),source=f('',false);
 const fields=new Map([['cost.land.qty',landQty],['cost.land.rate',land],['cost.broker.qty',zero],['cost.broker.rate',zero],['mix.0.kind',kind],['mix.0.count',qty],['source.planning',source]]);
 const fixture={fields:Z.fields,groups:{new_build:Z.rowsFor('new_build')}},model={mode:'new_build',costs:{land:{qty:'1',rate:''}}};
 assert.equal(ctx.errorFields('עלות חסרה או לא תקינה: קרקע או זכות יזמית',fields,fixture,model)[0],land);
 assert.equal(ctx.errorFields('תמהיל, שורה 1',fields,fixture,model)[0],qty);
 assert.equal(ctx.errorFields('נדרש מקור ותאריך: תכנון וזכויות',fields,fixture,model)[0],source);
 assert.equal(ctx.fieldInvalid(zero),false);
 assert.equal(ctx.errorFields('שגיאה לא מזוהה',fields,fixture,model).length,0);
});

test('PDF links require explicit server capability and point to same version full and short',()=>{
 const element=tag=>({tag,children:[],append(e){this.children.push(e)}});
 const ctx={document:{createElement:element}};vm.createContext(ctx);
 const s=fs.readFileSync(root+'matrix-zero.js','utf8');
 vm.runInContext(s.replace("import {mountProfessional,roleLinks,professionalPaths} from './matrix-professional-zero.js';\n",'').replace('export async function mount','async function mount'),ctx);
 const url='/api/estate/test/zero/saved-version',parent=element('div');
 assert.equal(ctx.reportViews(parent,url,true,false).children.filter(x=>x.tag==='a').length,2);
 const pdf=ctx.reportViews(parent,url,true,true).children;
 assert.equal(pdf.length,6);
 assert.equal(pdf[2].href,url+'?view=full&format=pdf');
 assert.equal(pdf[5].href,url+'?view=short&format=pdf&download=1');
 assert.match(s,/saveGeneration\('full'\)/);assert.match(s,/saveGeneration\('short'\)/);
 assert.match(s,/if\(k==='exchangeVAT'\)continue/);
});

test('property report viewer is scoped to fixed asset and PDF fallback honest',()=>{
 const s=fs.readFileSync(root+'matrix-zero.js','utf8');
 assert.match(s,/if\(fixedAsset&&id!==fixedAsset\)/);
 assert.match(s,/if\(fixedAsset\)\{assetSel.value=fixedAsset;return\}/);
 assert.match(s,/if\(fixedAsset&&selected!==fixedAsset\)/);
 assert.match(s,/PDF מוכן להורדה טרם זמין בשרת/);
 assert.match(s,/allowed\('zero_drive'\)&&ctx.driveConfigured/);
});

test('asset search supports address/city/code/ID, retains selected property, never changes active calculation',()=>{
 const ctx={document:{}};vm.createContext(ctx);const s=fs.readFileSync(root+'matrix-zero.js','utf8');vm.runInContext(s.replace("import {mountProfessional,roleLinks,professionalPaths} from './matrix-professional-zero.js';\n",'').replace('export async function mount','async function mount'),ctx);
 const assets=[{id:'uuid-one',code:'RE1003',title:'דוגמה',street:'ויתקין',house:'7',city:'תל אביב'},{id:'uuid-two',code:'RE1001',street:'השריון',house:'26',city:'נס ציונה'}];
 const ids=query=>Array.from(ctx.filterAssets(assets,query),x=>x.id);
 assert.deepEqual(ids('ויתקין 7'),['uuid-one']);assert.deepEqual(ids('תל אביב'),['uuid-one']);assert.deepEqual(ids('re1001'),['uuid-two']);assert.deepEqual(ids('RE-1001'),['uuid-two']);assert.deepEqual(ids('uuid-one'),['uuid-one']);assert.deepEqual(ids('ציונה 26'),['uuid-two']);
 assert.deepEqual(Array.from(ctx.filterAssets(assets,'לא קיים','uuid-one'),x=>x.id),['uuid-one']);
 assert.deepEqual(ids('לא קיים'),[]);assert.ok(ctx.assetOptionLabel(assets[0]).startsWith('ויתקין 7 תל אביב'));
 assert.match(s,/search.oninput=\(\)=>drawAssets\(assetSel.value\|\|ctx\?\.asset.id/);
 assert.match(s,/סכום לחישוב באחוזים \(₪\)/);assert.doesNotMatch(s,/בסיס ש״ח למס/);
});

test('generation indicator reports only acknowledged stage and uses indeterminate waiting',()=>{
 const make=tag=>({tag,children:[],dataset:{},append(e){this.children.push(e)},replaceChildren(){this.children=[]},setAttribute(){}});
 const ctx={document:{createElement:make}};vm.createContext(ctx);const s=fs.readFileSync(root+'matrix-zero.js','utf8');vm.runInContext(s.replace("import {mountProfessional,roleLinks,professionalPaths} from './matrix-professional-zero.js';\n",'').replace('export async function mount','async function mount'),ctx);
 const panel=make('div');ctx.generationStage(panel,'saving','ממתין');assert.equal(panel.dataset.stage,'saving');assert.equal(panel.children[1].tag,'progress');assert.equal(panel.children[1].value,undefined);
 ctx.generationStage(panel,'done','HTML נשמר');assert.equal(panel.dataset.stage,'done');assert.ok(!panel.children.some(x=>x.tag==='progress'));
 ctx.generationStage(panel,'error','בעיה');assert.equal(panel.dataset.stage,'error');assert.equal(panel.children[1].textContent,'בעיה');
 const a={disabled:false,isConnected:true},b={disabled:true,isConnected:true};const restore=ctx.lockGenerationControls({querySelectorAll(){return[a,b]}});assert.equal(a.disabled,true);restore();assert.equal(a.disabled,false);assert.equal(b.disabled,true);
 assert.match(s,/if\(pending\|\|!calculated\?\.ready\|\|!requestId/);
 assert.match(s,/if\(!r\?\.id\|\|r.id!==payload.request_id\)/);
 assert.match(s,/if\(saved\)\{requestId=null;calculated=null;save.disabled=true;saveShort.disabled=true/);
 assert.match(s,/אפשר לנסות שוב באותה בקשה/);
 assert.match(s,/PDF נוצר לפי דרישה/);
});

test('monthly financing is an explicit gated method, no invented rows or zeros, retains typed values',()=>{
 const ctx={document:{}};vm.createContext(ctx);const s=fs.readFileSync(root+'matrix-zero.js','utf8');vm.runInContext(s.replace("import {mountProfessional,roleLinks,professionalPaths} from './matrix-professional-zero.js';\n",'').replace('export async function mount','async function mount'),ctx);
 const old=[{revenue:'123.45',cost:'0',equity:'0',draw:'0',repay:'0',fees:'0',guarantees:'0'}],rows=ctx.resizeMonthlyRows(old,3);assert.equal(rows.length,3);assert.equal(rows[0],old[0]);assert.equal(rows[1].revenue,'');assert.equal(rows[1].guarantees,'');assert.equal(ctx.resizeMonthlyRows(old,0),null);assert.equal(ctx.resizeMonthlyRows(old,181),null);
 assert.equal(ctx.monthlyInputTotals(rows).revenue,null);assert.equal(ctx.monthlyInputTotals(old).revenue,123.45);assert.equal(ctx.monthlyInputTotals(old).cost,0);
 assert.equal(ctx.monthlyInputTotals([{...old[0],revenue:'1.999'}]).revenue,null);
 assert.match(s,/ctx.monthlyFinanceAvailable===true\|\|model.financeMode==='monthly'/);
 assert.match(s,/תזרים רבעוני קודם נשמר אך לא נכלל בחישוב החודשי/);
 assert.match(s,/if\(model.financeMode!=='monthly'\)\{const flow=/);
 assert.match(s,/if\(model.financeMode==='monthly'\)monthlyFundingResults\(results,r\)/);
});
test('monthly errors target exact missing row input, not fabricated subtotal, preserve old methods',()=>{
 const ctx={document:{}};vm.createContext(ctx);const s=fs.readFileSync(root+'matrix-zero.js','utf8');vm.runInContext(s.replace("import {mountProfessional,roleLinks,professionalPaths} from './matrix-professional-zero.js';\n",'').replace('export async function mount','async function mount'),ctx);
 const missing={value:'',dataset:{mzNumeric:'true'}},zero={value:'0',dataset:{mzNumeric:'true'}},subtotal={value:''},r=new Map([['monthly.rows.1.revenue',missing],['monthly.rows.1.cost',zero],['monthly.total.revenue',subtotal]]);
 assert.equal(ctx.errorFields('מימון חודשי: חודש 2 — נדרש סכום מפורש בשדות revenue',r,{},{mode:'new_build'})[0],missing);
 assert.equal(ctx.errorFields('מימון חודשי: סך התקבולים בלוח אינו שווה לתקבולי המכר ללא מע״מ',r,{},{mode:'new_build'})[0],subtotal);
 assert.equal(ctx.fieldInvalid(zero),false);
});

test('monthly schedule explicit exclusion of financing costs is never preselected',()=>{
 const s=fs.readFileSync(root+'matrix-zero.js','utf8');
 assert.match(s,/confirmCosts.checked=mf.costExcludesFinance===true/);
 assert.match(s,/confirmCosts.onchange=\(\)=>set\('costExcludesFinance',confirmCosts.checked\)/);
});
