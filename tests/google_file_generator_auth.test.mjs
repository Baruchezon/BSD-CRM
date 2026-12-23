import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const code=fs.readFileSync(new URL('../js/google-file-generator.js',import.meta.url),'utf8');
async function click(response) {
  let onClick, calls=[];
  const status={matches:()=>true,textContent:'',hidden:true};
  const button={dataset:{googleFileGenerator:'ea4f77f1-51ab-4d46-8204-64ca93f7f51a'},nextElementSibling:status,parentElement:{querySelector:()=>null},disabled:false};
  const ctx={
    document:{addEventListener:(name,fn)=>{onClick=fn}},
    window:{BSD_CONFIG:{CONNECTED_DOCUMENTS_API_URL:'https://example.test'},supabaseClient:{auth:{getSession:async()=>({data:{session:{access_token:'fake'}}})}}},
    fetch:async(url,opts)=>{calls.push([url.pathname,opts.method]);return response},
    AbortSignal,URL,Error,TypeError,
  };
  vm.runInNewContext(code,ctx);
  await onClick({target:{closest:()=>button}});
  return {status,calls,button};
}
test('shared Drive credential error is explained without triggering folder creation',async()=>{
  const {status,calls,button}=await click({ok:false,status:503,json:async()=>({code:'DRIVE_AUTH_REQUIRED'})});
  assert.match(status.textContent,/חידוש הרשאת החיבור/);assert.equal(status.hidden,false);
  assert.equal(calls.length,1);assert.equal(button.disabled,false);
});
test('400 remains a distinct invalid request message',async()=>{
  const {status,calls}=await click({ok:false,status:400,json:async()=>({code:'INVALID_REQUEST',error:'מזהה העסק אינו תקין'})});
  assert.equal(status.textContent,'מזהה העסק אינו תקין');assert.equal(calls.length,1);
});
test('old plain 503 responses remain compatible',async()=>{
  const {status}=await click({ok:false,status:503,json:async()=>{throw Error('not JSON')}});
  assert.match(status.textContent,/לא הצליח להתחבר/);
});
