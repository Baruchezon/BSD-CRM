const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync(require('node:path').join(__dirname,'../js/wa-center.js'),'utf8');
const PH='972501234567';
class El{
 constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.value='';this.textContent='';this.hidden=false;this.checked=false;this.disabled=false;this.map={};}
 setAttribute(){} append(...a){this.children.push(...a); if(this.tag==='select'||this.tag==='form')this.value=this.value||a[0]?.value||'';}
 add(x){this.append(x)} get options(){return this.children}
 replaceChildren(...a){this.children=a;this.value='';this.textContent=''}
 remove(){} close(){this.onclose?.()} showModal(){} focus(){}
 querySelector(s){return this.map[s]||this.querySelectorAll(s)[0]}
 querySelectorAll(s){if(s==='button')return this.buttons||[];if(s==='input,textarea'||s==='input'||s==='textarea'){let out=[];for(const c of this.children){if((s.includes(c.tag))&&(c.tag==='textarea'||c.tag==='input'))out.push(c);else out.push(...c.querySelectorAll(s))}return out}
 if(s==='input,textarea,select,button')return [...(this.buttons||[]),...Object.values(this.map).filter(x=>['input','select'].includes(x.tag)),...this.map['[data-fields]'].querySelectorAll('input,textarea')];
 return this.map[s]?[this.map[s]]:[];}
 set innerHTML(s){this.html=s;this.map={};
 if(this.tag==='dialog'){const form=new El('form'),input=new El('input'),a=new El('article'),section=new El('section'),b=new El('button');form.requestSubmit=()=>{this.search=form.onsubmit({preventDefault(){}})};this.map={article:a,section,input,button:b,form};}
 else if(s.includes('data-send077')){this.map={'[role=status]':new El(),'select':new El('select'),'[data-fields]':new El('section'),'[data-preview]':new El(),'input[type=checkbox]':new El('input'),'[data-send077]':new El('button'),'[data-send054]':new El('button')};this.buttons=[this.map['[data-send077]'],this.map['[data-send054]']];}
 else if(s.includes('מספר לשליחה זו בלבד')){this.map={input:new El('input'),p:new El('p'),textarea:new El('textarea')};this.buttons=[new El('button'),new El('button'),new El('button')];}
 }get innerHTML(){return this.html}
}
async function scenario({open=false,record=false,denied=false,uncertain=false}={}){
 const events=[];let dlg;
 const window={open:url=>events.push({via:'054',url}),confirm:()=>true};
 const W={esc:String,fmtPhone:String,normalize077:x=>{let n=String(x||'').replace(/\D/g,'');return n.length===12?n:null},isManager:()=>true,enabled:()=>true,KIND:{leads:'ליד'},uuid:()=> 'request-test',errorText:x=>x,delivery:{time:()=> '12:00'},toast:()=>{},templateDialog:async()=>{events.push({via:'template'});return false},sendPackage:async()=>{events.push({via:'package'});return true},
 call:async(action,p)=>{events.push({action,p});if(action==='find_recipient')return denied?{ok:true,records:[],direct:{allowed:false,reason:'opted_out'}}:{ok:true,records:[],direct:{allowed:true}};if(action==='direct_status')return {ok:true,phone:PH,window_open:open,templates:[{name:'bsd_lead_followup',description:'test',body:'שלום {{1}} {{2}}',params:[{key:'first_name',label:'שם',max:30},{key:'topic',label:'נושא',max:40}]},{name:'bsd_payment_request_he',description:'payment',body:'test',params:[]}]};if(action==='status')return {ok:true,mode:'live',configured:true,record:{phone:PH,name:'test',window_open:open,language:'he',opt_in:true,opted_out:false}};if(action==='send_direct')return uncertain?{ok:false,error:'uncertain'}:{ok:true,id:'mock'};return {ok:false};}};
 window.BSDWhatsApp=W;
 const ctx={window,document:{createElement:(tag)=>{const e=new El(tag);if(tag==='dialog')dlg=e;return e},body:{append(){}}},Option:class{constructor(text,value){this.textContent=text;this.value=value}},setTimeout:f=>{f();return 0},clearTimeout:()=>{}};
 vm.runInNewContext(code,ctx);
 W.openListComposer(record?{phone:PH,table:'leads',id:'mock',name:'test',text:'טיוטה'}:{phone:PH});
 if(!record){await dlg.search;if(!denied)await dlg.map.article.children[0].onclick();}
 else{await new Promise(resolve=>setImmediate(resolve));}
 return {events,dlg,section:dlg.map.section};
}
(async()=>{
 let x=await scenario();
 let s=x.section,sel=s.map.select,go=s.map['[data-send077]'],personal=s.map['[data-send054]'],fields=s.map['[data-fields]'],consent=s.map['input[type=checkbox]'];
 assert.equal(sel.value,'text');assert.equal(sel.options.length,2);assert.equal(go.disabled,false);
 fields.querySelector('textarea').value='hello';fields.oninput();consent.checked=true;consent.onchange();
 assert.equal(personal.disabled,false);personal.onclick();assert.match(x.events.find(e=>e.via==='054').url,/972501234567\?text=hello/);
 await go.onclick();assert.equal(sel.value,'bsd_lead_followup');assert.equal(go.disabled,true);fields.querySelectorAll('input').forEach(e=>e.value='x');consent.checked=true;consent.onchange();assert.equal(go.disabled,false);await go.onclick();assert.equal(x.events.filter(e=>e.action==='send_direct').length,1);
 x=await scenario({open:true,uncertain:true});s=x.section;go=s.map['[data-send077]'];fields=s.map['[data-fields]'];consent=s.map['input[type=checkbox]'];fields.querySelector('textarea').value='test';consent.checked=true;consent.onchange();await go.onclick();await go.onclick();assert.equal(x.events.filter(e=>e.action==='send_direct').length,1);assert.equal(go.disabled,true);
 x=await scenario({denied:true});assert.equal(x.dlg.map.article.children.length,0);
 x=await scenario({record:true});s=x.section;assert.equal(s.map.textarea.value,'טיוטה');assert.equal(s.buttons[0].textContent,'בחירת תבנית ל 077');s.buttons[1].onclick();assert.equal(x.events.filter(e=>e.via==='054').length,1);await s.buttons[0].onclick();await new Promise(resolve=>setImmediate(resolve));assert.equal(x.events.filter(e=>e.via==='template').length,1);
 console.log('PASS: 054 opens exact recipient; closed 077 redirects to approved template; consent gating; payment template excluded; direct send once; uncertain not resent; opt-out blocked; linked draft and channel handling.');
})().catch(e=>{console.error(e);process.exitCode=1});
