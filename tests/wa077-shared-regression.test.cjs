const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');const code=fs.readFileSync(require('node:path').join(__dirname,'../js/whatsapp-api.js'),'utf8');
const phone='972501234567';
const win={crypto:require('node:crypto').webcrypto,BSD_CONFIG:{WHATSAPP_API_UI:true,SUPABASE_URL:'https://example.invalid'},supabaseClient:{auth:{getSession:async()=>({data:{session:{access_token:'mock'}}})}}};
const ctx={window:win,console:{warn(){}},fetch:async()=>({ok:true,status:200,json:async()=>({ok:true,id:'mock',message_status:'accepted'})}),AbortSignal,Uint8Array};
vm.runInNewContext(code,ctx);
(async()=>{
 win.BSDWhatsApp.delivery={afterSend(){throw Error('UI unavailable')}};
 let r=await win.BSDWhatsApp.call('send_text',{text:'test'});assert.equal(r.ok,true);assert.equal(r.id,'mock');
 win.supabaseClient.auth.getSession=async()=>{throw Error('auth network')};r=await win.BSDWhatsApp.call('status');assert.equal(r.error,'network');
 win.supabaseClient.auth.getSession=async()=>({data:{session:null}});r=await win.BSDWhatsApp.call('status');assert.equal(r.error,'unauthorized');
 win.supabaseClient.auth.getSession=async()=>({data:{session:{access_token:'mock'}}});
 let count=0;ctx.fetch=async()=>({ok:true,status:200,json:async()=>({ok:true,templates:[{name:'t'+(++count)}]})});assert.equal((await win.BSDWhatsApp.templates())[0].name,'t1');assert.equal((await win.BSDWhatsApp.templates())[0].name,'t2');
 console.log('PASS: provider response survives delivery UI error; auth and network failures resolve safely; template list never stale.');
})().catch(e=>{console.error(e);process.exitCode=1});
