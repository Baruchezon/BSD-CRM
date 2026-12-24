import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

test('database signals coalesce, queue while busy, and recover by fallback without trusting row contents',async()=>{
 const timers=new Map(), listener=new Map();let id=0, onChange, subscribed, poll, ready=true, removed=false;const batches=[];
 const root={document:{hidden:false,addEventListener:(k,v)=>listener.set(k,v),removeEventListener:()=>{}},addEventListener:(k,v)=>listener.set(k,v),removeEventListener:()=>{},setTimeout:fn=>{timers.set(++id,fn);return id},clearTimeout:k=>timers.delete(k),setInterval:fn=>{poll=fn;return ++id},clearInterval:()=>{}};
 const channel={on:(type,filter,cb)=>{assert.equal(type,'postgres_changes');assert.equal(filter.table,'bsd_reporting_signal');onChange=cb;return channel},subscribe:cb=>{subscribed=cb;return channel}};
 vm.runInNewContext(fs.readFileSync(new URL('../js/reporting-live.js',import.meta.url),'utf8'),{window:root,Math});
 const stop=root.BSDReportingLive.start({channel:()=>channel,removeChannel:()=>{removed=true}},'test',async scopes=>batches.push(Array.from(scopes)),{ready:()=>ready,scopes:['businesses','leads']});
 const tick=async()=>{let [k,fn]=timers.entries().next().value;timers.delete(k);await fn()};
 subscribed('SUBSCRIBED');await tick();assert.deepEqual(batches,[[]]);
 onChange({new:{scope:'businesses'}});onChange({new:{scope:'leads'}});onChange({new:{scope:'brokers'}});assert.equal(timers.size,1);
 ready=false;await tick();assert.equal(batches.length,1);
 ready=true;await tick();assert.deepEqual(batches[1],['businesses','leads']);
 root.document.hidden=true;onChange({new:{scope:'leads'}});await tick();assert.equal(timers.size,0);assert.equal(batches.length,2);
 root.document.hidden=false;listener.get('visibilitychange')();await tick();assert.deepEqual(batches[2],['leads']);
 poll();await tick();assert.deepEqual(batches[3],[]);
 stop();assert.equal(removed,true);
});
