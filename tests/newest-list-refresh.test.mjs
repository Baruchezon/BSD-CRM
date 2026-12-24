import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = p => fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('js/newest-list.js');
function harness(){
  let now=0,overlay=false,tick,scroll=[],calls=0;
  const handlers=new Map(), docHandlers=new Map(), fields={fSearch:{value:'previous'},fAgreement:{value:'signed'}};
  const doc={visibilityState:'visible',querySelector:()=>overlay?{}:null,getElementById:id=>fields[id],
    addEventListener:(name,fn)=>docHandlers.set(name,fn),removeEventListener:name=>docHandlers.delete(name)};
  const window={document:doc,addEventListener:(name,fn)=>handlers.set(name,fn),removeEventListener:name=>handlers.delete(name),
    setInterval:fn=>{tick=fn;return 1},clearInterval:()=>{tick=null},scrollTo:(...args)=>scroll.push(args),requestAnimationFrame:fn=>fn()};
  vm.runInNewContext(source,{window,Date:{now:()=>now},console});
  const api=window.BSDNewestList;
  return {api,doc,fields,scroll,handlers,docHandlers,time:n=>{now=n},showOverlay:v=>{overlay=v},
    subscribe:()=>api.watch({enabled:()=>true,refresh:async()=>{calls++}}),count:()=>calls,tick:()=>tick()};
}
test('list revalidates on return and on visible timer, never when a card is open or tab hidden',async()=>{
  const h=harness(),stop=h.subscribe();
  h.time(3000);await h.handlers.get('focus')();assert.equal(h.count(),1);
  await h.docHandlers.get('visibilitychange')();assert.equal(h.count(),1,'same event burst deduplicated');
  h.time(63000);h.showOverlay(true);await h.tick();assert.equal(h.count(),1);
  h.showOverlay(false);h.doc.visibilityState='hidden';await h.tick();assert.equal(h.count(),1);
  h.doc.visibilityState='visible';await h.docHandlers.get('visibilitychange')();assert.equal(h.count(),2);
  h.time(123000);await h.tick();assert.equal(h.count(),3);
  stop();assert.equal(h.handlers.size,0);assert.equal(h.docHandlers.size,0);
});
test('new record reset clears hiding filters and returns to top',()=>{
  const h=harness();h.api.reset({fSearch:'',fAgreement:'all',missing:''});h.api.top();
  assert.equal(h.fields.fSearch.value,'');assert.equal(h.fields.fAgreement.value,'all');assert.equal(h.scroll.length,2);
  for(const pos of h.scroll)assert.deepEqual(pos,[0,0]);
});
test('broker readers paginate and never return incomplete success on error',async()=>{
  const h=harness();const rows=Array.from({length:1205},(_,id)=>({id}));
  const result=await h.api.allPages(()=>({range:async(start,end)=>({data:rows.slice(start,end+1),error:null})}));
  assert.equal(result.data.length,1205);assert.equal(result.error,null);
  const failure=await h.api.allPages(()=>({range:async(start,end)=>start?{error:{message:'offline'}}:{data:rows.slice(start,end+1)}}));
  assert.equal(failure.data,null);assert.equal(failure.error.message,'offline');
});
test('all four live primary lists always sort by original creation, even after an old card was edited',()=>{
  const records=[{id:'old',created_at:'2026-09-01',updated_at:'2026-12-24'},{id:'recent',created_at:'2026-12-23'},{id:'new',created_at:'2026-12-24'},{id:'missing'}];
  for(const file of ['leads-hub.html','leads.html','businesses.html','brokers.html']){
    const html=read(file), variable=file==='brokers.html'?'filtered':'rows';
    const section=html.slice(html.indexOf('function renderTable(){'));
    const sort=section.split('\n').find(l=>l.trim().startsWith(variable+'.sort('));
    assert.ok(sort,file);const rows=records.map(r=>({...r}));vm.runInNewContext(sort,{[variable]:rows});
    assert.deepEqual(rows.map(r=>r.id),['new','recent','old','missing'],file);
    assert.match(html,/BSDNewestList\.watch\(/);assert.match(html,/BSDNewestList\.top\(/);
    for(const [,js] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))new vm.Script(js,{filename:file});
  }
});
