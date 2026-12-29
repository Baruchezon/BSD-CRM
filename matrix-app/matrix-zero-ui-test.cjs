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
test('actual browser · strength and financing controls, legal fields labeled, mobile editing without horizontal page overflow',{skip:!available?'Chromium binary unavailable; run with MATRIX_TEST_CHROMIUM on a browser-ready host':false},async t=>{
 let latest;
 const server=http.createServer(async(req,res)=>{
  if(req.url==='/api/zero/assets')return res.end(JSON.stringify([a]));
  if(req.url==='/api/estate/'+id+'/zero')return res.end(JSON.stringify(example()));
  if(req.url.endsWith('/calculate')){let body='';for await(const chunk of req)body+=chunk;latest=JSON.parse(body).model;return res.end(JSON.stringify({ready:false,errors:['בדיקה סינתטית בלבד'],lines:[]}))}
  if(req.url.startsWith('/original/js/')){const key=req.url.split('/').pop();if(!['matrix-zero.js','matrix-zero.css'].includes(key)){res.statusCode=404;return res.end()}res.setHeader('Content-Type',key.endsWith('.css')?'text/css':'text/javascript');return res.end(fs.readFileSync(root+key))}
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html dir="rtl"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#111;color:white"><main id="matrixZeroPanel"></main><script type="module">import {mount} from "/original/js/matrix-zero.js";mount(document.querySelector("main"),"'+id+'")</script>');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const browser=await chromium.launch({executablePath:browserPath,args:['--no-sandbox'],headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.on('dialog',d=>d.accept());
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.getByLabel('שטח ליבה ושירות קיים שנשמר (מ״ר)').fill('15');
 await page.getByLabel('שטח מרתף קיים שנשמר (מ״ר)').fill('0');
 await page.getByLabel('בסיס תקרת שטח עילי').selectOption('total_including_retained');
 await page.getByLabel('שטח פנימי קיים שנשמר',{exact:true}).fill('65');
 await page.getByLabel('שיטת חישוב מימון').selectOption('selected_rates');
 await page.locator('.mz-finance-list').getByText('משפטי יזם',{exact:true}).click();
 await page.getByLabel('מקור ותאריך · סעיפי בסיס המימון').fill('הסכם סינתטי');
 await page.getByLabel('בסיס בטחונות מתועד ש״ח').fill('1234');
 await page.getByText('תכנון ויועצים',{exact:true}).click();
 await page.getByLabel('שיטת שכר משפטי יזם').selectOption('percent_residential_sales');
 const rate=page.getByLabel('שיעור חוזי %');
 await rate.fill('2');
 await page.getByLabel('בסיס המכר',{exact:true}).selectOption('net');
 await page.getByLabel('יחידות תמורה נוספות בעין').selectOption('no');
 await page.getByLabel('תשלומי רוכשים ישירים נטו ש״ח').fill('0');
 await page.getByLabel('מקדמות ששולמו נטו ש״ח').fill('0');
 await page.getByLabel('חוזה ותאריך + אסמכתאות תשלום').fill('מקור סינתטי בלבד');
 await page.getByText('חישוב ובדיקת נתונים',{exact:true}).click();
 await page.waitForTimeout(800);
 assert.equal(latest.mode,'strengthen');assert.equal(latest.data.retainedCore,'15');assert.equal(latest.mix[0].existingArea,'65');
 assert.deepEqual(latest.financeCostKeys,['legal']);assert.equal(latest.data.securityBase,'1234');assert.equal(latest.costs.legal.rate,'2');assert.equal(latest.costs.legal.includeInKind,false);
 const dimensions=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
 assert.ok(dimensions.scroll<=dimensions.width+2,JSON.stringify(dimensions));
 const label=await rate.locator('..').locator('span').first().evaluate(x=>({width:x.getBoundingClientRect().width,clip:getComputedStyle(x).clipPath}));assert.ok(label.width>20);assert.equal(label.clip,'none');
 assert.equal(await page.getByText('הפקה ושמירת גרסה בכרטיס ובדרייב',{exact:true}).isDisabled(),true);
});

test('UI chooses strengthening only for matching type and pilot permission, and financing controls do not preselect costs',()=>{
 const element=tag=>({tag,children:[],append(e){this.children.push(e)},value:''});
 const ctx={document:{createElement:element}};vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(root+'matrix-zero.js','utf8').replace('export async function mount','async function mount'),ctx);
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
 vm.runInContext(s.replace('export async function mount','async function mount'),ctx);
 const parent=element('div'),url='/api/estate/fixture/zero/version-one';
 const both=ctx.reportViews(parent,url,true);
 assert.equal(both.children.length,2);
 assert.equal(both.children[0].href,url);
 assert.equal(both.children[1].href,url+'?view=short');
 assert.equal(ctx.reportViews(parent,url,false).children.length,1);
 assert.match(s,/h\.has_short===true/);
 assert.match(s,/r\.variants\?\.includes\('short'\)===true/);
 assert.match(s,/if\(!allowed\('zero_view'\)\)return/);
 const member=fs.readFileSync(root+'matrix-member.js','utf8');assert.match(member,/if\(x\.has_short===true\)link/);
 const estate=fs.readFileSync(root+'estate.js','utf8');assert.match(estate,/zero: t\("דוח אפס"/);
 const nav=estate.slice(estate.indexOf('const nav ='),estate.indexOf('root.innerHTML =',estate.indexOf('const nav =')));
 assert.match(nav,/visibleMenu.includes\("zero"\)\?\["zero"\]/);
 assert.doesNotMatch(nav,/\["check","report","zero"/);
});
