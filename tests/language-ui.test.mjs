import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const load=p=>readFileSync(new URL('../js/'+p+'.js',import.meta.url),'utf8');
function make(){
 const document={addEventListener(){},body:{append(){}},createElement(){
  const controls={'input[type=checkbox]':{parentElement:{append(){}}},'select':{parentElement:{},value:'he'},'button':{},small:{}};
  return {style:{},querySelector:k=>controls[k],querySelectorAll:()=>[{},{}],showModal(){ctx.checked=controls.select;this.returnValue=controls.button.disabled?'cancel':'ok';this.onclose()},remove(){}}
 }};
 const ctx={document,crypto,alert(m){ctx.alertText=m},CURRENT_PROFILE:{id:'staff'},renderTable(){},ALL_BIZ:[{id:'one'}],ALL_LEADS:[{id:'one'}],ALL_BROKERS:[{id:'one'}]};
 ctx.window=ctx;
 vm.runInNewContext(load('customer-language'),ctx);
 vm.runInNewContext(load('whatsapp-api'),ctx);
 return ctx;
}
for(const table of ['businesses','leads','brokers'])test(table+' flags default to Hebrew, save English, roll back on failure',async()=>{
 const ctx=make(),lang=ctx.BSDLanguage;
 assert.match(lang.picker(table,null),/data-choice="he" aria-pressed="true"/);
 assert.match(lang.picker(table,{owner_language:'en'}),/data-choice="en" aria-pressed="true"/);
 const buttons=['en','he'].map(choice=>({dataset:{choice},style:{},closest:()=>box,setAttribute(){}}));
 const field={value:'he'},status={};
 const box={dataset:{id:'one',table},querySelector:s=>s==='input'?field:status,querySelectorAll:()=>buttons};
 let fail=false;
 ctx.supabaseClient={from(t){assert.equal(t,table);return {update(v){this.val=v;return this},eq(){return this},select(){return this},async single(){return fail?{error:'reject'}:{data:this.val}}}}};
 await lang.change(buttons[0]);assert.equal(field.value,'en');
 fail=true;await lang.change(buttons[1]);assert.equal(field.value,'en');assert.match(status.textContent,/לא נשמרה/);
 fail=false;await lang.change(buttons[1]);assert.equal(field.value,'he');
});
for(const open of [true,false])test('077 language locked and consent dialog respects window '+open,async()=>{
 const ctx=make(),W=ctx.BSDWhatsApp,calls=[];
 W.call=async(action,body)=>{if(action==='status')return {ok:true,configured:true,mode:'live',record:{language:'en',name:'שם',phone:'306900000000',window_open:open},ready:['bsd_portal_requested_he']};calls.push(body);return {ok:true}};
 const res=await W.sendPackage({table:'businesses',id:'one'},'portal',{language:'he'});
 assert.equal(ctx.checked?.disabled,true,ctx.alertText);
 assert.equal(ctx.checked.value,'en');assert.equal(res,open);assert.equal(calls.length,open?1:0);
 if(open)assert.equal(calls[0].language,'en');
});
