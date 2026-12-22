import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const load=p=>readFileSync(new URL('../js/'+p+'.js',import.meta.url),'utf8');
function make(){
 const document={addEventListener(){},body:{append(){}},createElement(){
  const consent={},controls={'input[type=checkbox]':consent,'input[type=tel]':{},'select':{parentElement:{},value:'he'},
   'button':{style:{}},small:{style:{}},'[data-preview]':{},'[value=cancel]':{},form:{}};
  return {style:{},setAttribute(){},querySelector:k=>controls[k],close(){this.onclose()},remove(){},
    showModal(){ctx.checked=controls.select;Promise.resolve().then(()=>{
      if(controls.button.disabled)return this.close();
      consent.checked=true;controls.form.onsubmit({preventDefault(){}});
    })}}
 }};
 const ctx={document,crypto,clearTimeout,setTimeout,alert(m){ctx.alertText=m},CURRENT_PROFILE:{id:'staff'},renderTable(){},ALL_BIZ:[{id:'one'}],ALL_LEADS:[{id:'one'}],ALL_BROKERS:[{id:'one'}]};
 ctx.window=ctx;
 vm.runInNewContext(load('customer-language'),ctx);
 vm.runInNewContext(load('whatsapp-api'),ctx);
 return ctx;
}
for(const table of ['businesses','leads','brokers'])test(table+' flags default to Hebrew, save English, roll back on failure',async()=>{
 const ctx=make(),lang=ctx.BSDLanguage;
 assert.match(lang.picker(table,null),/data-choice="he" aria-pressed="true"/);
 assert.match(lang.picker(table,{owner_language:'en'}),/data-choice="en" aria-pressed="true"/);
 const buttons=['en','he'].map(choice=>({dataset:{choice},firstElementChild:{style:{}},closest:()=>box,setAttribute(k,v){this[k]=v}}));
 const field={value:'he'},status={};
 const box={dataset:{id:'one',table},querySelector:s=>s==='input'?field:status,querySelectorAll:()=>buttons};
 let fail=false;
 ctx.supabaseClient={from(t){assert.equal(t,table);return {update(v){this.val=v;return this},eq(){return this},select(){return this},async single(){return fail?{error:'reject'}:{data:this.val}}}}};
 await lang.change(buttons[0]);assert.equal(field.value,'en');assert.equal(buttons[0]['aria-pressed'],'true');assert.match(status.textContent,/נשמר/);
 fail=true;await lang.change(buttons[1]);assert.equal(field.value,'en');assert.match(status.textContent,/לא נשמרה/);
 fail=false;await lang.change(buttons[1]);assert.equal(field.value,'he');assert.equal(buttons[1]['aria-pressed'],'true');assert.match(status.textContent,/נשמר/);
});
for(const open of [true,false])test('077 language locked and consent dialog respects window '+open,async()=>{
 const ctx=make(),W=ctx.BSDWhatsApp,calls=[];
 W.call=async(action,body)=>{if(action==='status')return {ok:true,configured:true,mode:'live',record:{language:'en',name:'שם',phone:'306900000000',window_open:open},ready:['bsd_portal_requested_he']};calls.push(body);return {ok:true}};
 const res=await W.sendPackage({table:'businesses',id:'one'},'portal',{language:'he'});
 assert.equal(ctx.checked?.disabled,true,ctx.alertText);
 assert.equal(ctx.checked.value,'en');assert.equal(res,open);assert.equal(calls.length,open?1:0);
 if(open)assert.equal(calls[0].language,'en');
});

test('labels isolate Hebrew and English names from the flag direction',()=>{
 const L=make().BSDLanguage;
 for(const name of ['מריאנה','Mariana','123 Mariana']){
   const html=L.label({owner_language:'en'},name);
   assert.match(html,/^<span dir="rtl"[^>]*display:inline-flex;flex-direction:row/);
   assert.ok(html.indexOf('aria-label="אנגליה"')<html.indexOf('<bdi style='));
   assert.ok(html.includes('>'+name+'</bdi>'));
 }
 assert.equal(L.label(null,'Legacy'),'<bdi>Legacy</bdi>');
});
test('business card keeps the picker outside the tab panes and inside the form',()=>{
 const html=readFileSync(new URL('../businesses.html',import.meta.url),'utf8');
 const section=html.slice(html.indexOf('function openBizForm(id)'));
 assert.match(section,/<form id="bizForm">\s*\$\{BSDLanguage\.picker\('businesses',biz,/);
 assert.ok(html.includes("c !== modalActions && !c.matches('[data-customer-lang]')"));
 assert.match(html,/#bizForm > \[data-customer-lang\]\{flex:0 0 auto/);
});
test('the language selector on a new business is saved with its card',async()=>{
 const lang=make().BSDLanguage,field={value:'he'},status={};
 const buttons=['en','he'].map(choice=>({dataset:{choice},firstElementChild:{style:{}},closest:()=>box,setAttribute(){}}));
 const box={dataset:{id:'',table:'businesses'},querySelector:s=>s==='input'?field:status,querySelectorAll:()=>buttons};
 await lang.change(buttons[0]);assert.equal(field.value,'en');
 assert.match(status.textContent,/אנגלית/);
});
