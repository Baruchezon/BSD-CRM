import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
const W=require('../js/whatsapp-api.js');
const code=readFileSync(new URL('../js/people-list-contact.js',import.meta.url),'utf8');
function setup(){
 const invoked=[],children={'.pc-077':{},'.pc-close':{},a:{addEventListener(){}}};
 const dialog={setAttribute(){},querySelector:s=>children[s],showModal(){this.shown=true},close(){this.closed=true},addEventListener(){},remove(){}};
 const ctx={BSDWhatsApp:{...W,enabled:()=>true,openListComposer:r=>invoked.push(r)},document:{createElement:()=>dialog,body:{append(){}}}};
 ctx.window=ctx;vm.runInNewContext(code,ctx);
 return {api:ctx.BSDPeopleContact,invoked,children,dialog};
}
test('valid, duplicate, international and missing phone numbers',()=>{
 const {api}=setup();
 const output=api.render(['0541234567','+972541234567'],{table:'leads',id:'fixture',name:'<script>'});
 assert.equal((output.match(/tel:/g)||[]).length,1);
 assert.match(output,/tel:\+972541234567/);
 assert.match(output,/data-pc-name="&lt;script&gt;"/);
 assert.match(api.render('+442071234567'),/tel:\+442071234567/);
 assert.doesNotMatch(api.render('garbage'),/tel:/);
 assert.equal((api.render('').match(/disabled/g)||[]).length,2);
 assert.doesNotMatch(api.render('0541234567',{blocked:true}),/tel:/);
 assert.match(api.render('0541234567',{waBlocked:true}),/pc-wa[^>]*disabled/);
});
test('manual WhatsApp selection keeps 054 recipient and opens existing 077 composer without sending',()=>{
 const {api,dialog,children,invoked}=setup();
 api.choose({disabled:false,dataset:{pcPhone:'972541234567',pcTable:'leads',pcId:'fixture',pcName:'בדיקה'}});
 assert.equal(dialog.shown,true);
 assert.match(dialog.innerHTML,/https:\/\/wa\.me\/972541234567/);
 assert.equal(invoked.length,0);
 children['.pc-077'].onclick();
 assert.equal(dialog.closed,true);
 assert.equal(invoked.length,1);
 assert.equal(invoked[0].table,'leads');
 assert.equal(invoked[0].id,'fixture');
 assert.equal(invoked[0].phone,'972541234567');
});
test('all primary people lists load shared actions and list composer',()=>{
 for(const path of ['leads.html','leads-hub.html','site-buyers.html','training-admin.html','brokers.html','followup-center.html']){
   const html=readFileSync(new URL('../'+path,import.meta.url),'utf8');
   assert.match(html,/js\/people-list-contact\.js/);
   assert.match(html,/js\/wa-center\.js/);
   assert.match(html,/css\/people-list-contact\.css/);
   const body=path==='followup-center.html'?readFileSync(new URL('../js/followup-center.js',import.meta.url),'utf8'):html;
   assert.match(body,/BSDPeopleContact\.render\(/);
 }
});
