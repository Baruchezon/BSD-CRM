const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const scriptFile='public/original/js/matrix-portfolio.js';
const estateFile='public/original/js/estate.js';
const htmlFile='public/original/real-estate.html';
const asset=(id,payload={})=>({id,kind:'asset',title:id,reference_code:id,updated_at:'2026-12-28T00:00:00Z',payload});
const assets=[
  asset('land',{type:'land',deal:'full',city:'DEMO-LAND',price:100}),
  asset('renewal',{type:'renewal',deal:'combo',city:'DEMO-RENEWAL'}),
  asset('office',{type:'retail',subtype:'offices',deal:'full',city:'DEMO-OFFICE'}),
  asset('factory',{type:'industrial',deal:'lease',rent:1000}),
  asset('home',{type:'homeType',deal:'full'}),
  asset('leased-home',{type:'homeType',deal:'longLease',rent:2500}),
  asset('other',{type:'other',deal:'study'}),
];
function load(ctx={}){
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(scriptFile,'utf8'),ctx);
  return ctx;
}
test('portfolio categories only classify actual asset records and preserve all existing types',()=>{
  const ctx=load();
  const p=ctx.MatrixPortfolio;
  assert.deepEqual({...p.counts([...assets,{kind:'task',payload:{type:'land'}}])},{all:7,land:1,renewal:1,income:3,homes:2});
  assert.equal(p.includes(assets[2],'income'),true);
  assert.equal(p.includes(assets[5],'homes'),true);
  assert.equal(p.includes(assets[5],'income'),true);
  assert.equal(p.includes(assets[4],'income'),false);
  assert.equal(p.primary(assets[6]),'all');
  assert.equal(p.includes(assets[0],'bad'),false);
});
test('existing dashboard renders category buttons, accurate filter results, edit scope and search',()=>{
  const controls={};
  for(const key of ['portfolioQuery','dealFilter','sourceFilter','sourceSort','portfolioHeading','portfolioRows','portfolioCount'])controls[key]={value:'',textContent:'',innerHTML:'',scrollIntoView(){}};
  const buttons=['all','land','renewal','income','homes'].map(key=>({dataset:{matrixBand:key},attrs:{},setAttribute(k,v){this.attrs[k]=v},addEventListener(k,fn){this[k]=fn}}));
  let frameHtml='';
  const context=load({
    window:{matchMedia:()=>({matches:true})},
    root:{querySelectorAll:()=>buttons},
    $:id=>controls[id],
    t:he=>he,
    L:k=>String(k||''),
    esc:s=>String(s).replace(/[<>]/g,''),
    ic:k=>'<svg>'+k+'</svg>',
    btn:(act,html,cls,id='')=>'<button data-act="'+act+'" data-id="'+id+'" class="'+(cls||'')+'">'+html+'</button>',
    head:(title,btn='')=>'<h2>'+title+'</h2>'+btn,
    card:s=>'<section>'+s+'</section>',
    add:()=>'',edit:()=>false,profile:{first_name:'Demo'},
    rows:k=>k==='asset'?[...assets]:[],find:()=>null,
    D:{query:s=>a=>a.title.includes(s)||String(a.payload.city||'').includes(s)},searchText:()=>'',options:()=>'',metrics:()=>'',
    newTask:()=>[],line:()=>'',desc:()=>'',none:()=>'<small>none</small>',row:s=>s,legend:()=>'',
    frame:(_,s)=>{frameHtml=s},join:a=>a.filter(Boolean).join(' · '),cash:n=>String(n),photo:()=>'',named:a=>a.title,lang:'he',
  });
  context.window.MatrixPortfolio=context.MatrixPortfolio;
  const source=fs.readFileSync(estateFile,'utf8');
  const from=source.indexOf('  function home()'),to=source.indexOf('  function legend()',from);
  vm.runInContext(source.slice(from,to)+'\nhome();',context);
  assert.match(frameHtml,/data-matrix-band="land"/);
  assert.match(frameHtml,/data-matrix-band="renewal"/);
  assert.match(frameHtml,/data-matrix-band="income"/);
  assert.match(frameHtml,/data-matrix-band="homes"/);
  assert.doesNotMatch(frameHtml,/data-act="add:asset"/);
  assert.match(frameHtml,/<details class="matrix-more">/);
  assert.doesNotMatch(frameHtml,/נכס מגורים מניב יכול להופיע|לחיצה תציג את רשימת הנכסים|מועמדים לבדיקת תשואה/);
  assert.equal(controls.portfolioCount.textContent,'7 / 7');
  buttons.find(x=>x.dataset.matrixBand==='land').click();
  assert.equal(controls.portfolioCount.textContent,'1 / 1');
  assert.match(controls.portfolioRows.innerHTML,/data-id="land"/);
  assert.doesNotMatch(controls.portfolioRows.innerHTML,/data-id="other"/);
  buttons.find(x=>x.dataset.matrixBand==='income').click();
  assert.equal(controls.portfolioCount.textContent,'3 / 3');
  assert.match(controls.portfolioRows.innerHTML,/data-id="leased-home"/);
  assert.match(controls.portfolioRows.innerHTML,/2500/);
  assert.match(controls.portfolioRows.innerHTML,/שכירות חודשית/);
  assert.equal(buttons.find(x=>x.dataset.matrixBand==='income').attrs['aria-pressed'],'true');
  assert.equal(buttons.find(x=>x.dataset.matrixBand==='land').attrs['aria-pressed'],'false');
  controls.portfolioQuery.value='office';
  controls.portfolioQuery.oninput();
  assert.equal(controls.portfolioCount.textContent,'1 / 3');
  assert.match(controls.portfolioRows.innerHTML,/data-id="office"/);
  assert.doesNotMatch(controls.portfolioRows.innerHTML,/data-id="factory"/);
  context.edit=()=>true;
  vm.runInContext('home();',context);
  assert.match(frameHtml,/data-act="add:asset"/);
  assert.equal((frameHtml.match(/data-act="add:asset"/g)||[]).length,1);
});
test('no new app dependencies, existing logo navigation and all original nav routes retained',()=>{
  const source=fs.readFileSync(estateFile,'utf8');
  const html=fs.readFileSync(htmlFile,'utf8');
  assert.ok(html.indexOf('matrix-portfolio.js')<html.indexOf('js/estate.js'));
  const frame=source.slice(source.indexOf('  function frame('),source.indexOf('  const codeOf'));
  for(const key of ['home','asset','homes','task','check','report','zero','evidence','gallery','plan','investor','agent','match','finance','loan','compare','deals','world','access']){
    assert.ok(frame.includes('"'+key+'"'),key);
  }
  const bridge=fs.readFileSync('public/original/bridge.js','utf8');
  assert.match(bridge,/aside button\[data-act="home"\]/);
  assert.match(source,/id="estateFiles"/);
  assert.match(source,/href="#estateFiles"/);
});

test('stored referrer only, address first, no inferred roles, alphabetical referrer sort',()=>{
 const p=load().MatrixPortfolio;
 const lookup=id=>id==='broker-a'?{title:'דוגמה מתווך'}:null;
 const tr=k=>({agent:'מתווך',owner:'בעל הנכס',friend:'חבר'})[k];
 const a=asset('a',{street:'רחוב דוגמה',house:7,city:'תל אביב',origin:'agent',agentId:'broker-a'});
 assert.equal(p.address(a),'רחוב דוגמה 7 תל אביב');
 assert.equal(p.source(a,lookup,tr).label,'דוגמה מתווך (מתווך)');
 assert.equal(p.source(asset('b',{origin:'other',referrer:'דוגמה בלבד'}),lookup,tr).label,'דוגמה בלבד');
 assert.equal(p.source(asset('c',{origin:'agent',agentId:'unresolved'}),lookup,tr).label,'');
 assert.equal(p.source(asset('d',{origin:'owner',ownerName:'שם לדוגמה'}),lookup,tr).label,'שם לדוגמה (בעל הנכס)');
 const get=x=>p.source(x,lookup,tr),first=asset('f',{origin:'other',referrer:'אהרון'}),last=asset('l',{origin:'other',referrer:'תמר'}),missing=asset('n',{});
 assert.deepEqual(Array.from(p.sortSources([last,missing,first],get,true),x=>x.id),['f','l','n']);
 assert.deepEqual(Array.from(p.sortSources([first,missing,last],get,false),x=>x.id),['l','f','n']);
});
