'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const src=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const {stripTypeScriptTypes}=require('node:module');
require('../js/estate-members.js');
test('Dashboard has a non-interactive first render with no owner information',()=>{
 const page=src('real-estate.html'),shell=page.split('<body>')[1].split('<script')[0];
 assert.match(shell,/mx-initial" inert/);assert.match(shell,/portfolioFilters/);
 assert.doesNotMatch(shell,/id="loading"|data-act|data-id|@|RE\d{4}/);
 assert.ok(!page.match(/<script src=/));
 assert.match(src('js/auth.js'),/returnToEstate\) window.location.replace\('login.html\?next=matrix'\)/);
 assert.match(src('login.html'),/get\('next'\) === 'matrix'\)\{\s+location.replace\('real-estate.html'\)/);
});
test('Recipients use a complete normalized number; incomplete destinations are rejected',()=>{
 for(const input of ['050 123 4567','+972501234567','972501234567'])assert.equal(MatrixMembers.phone(input),'+972501234567');
 assert.equal(MatrixMembers.phone('0501234'),'');assert.equal(MatrixMembers.phone('invalid'),'');
});
function handler({role='admin',active=true,force=false,allow=false,mode='email'}={}){
 const source=stripTypeScriptTypes(src('supabase/functions/matrix-members/index.ts').replace(/^import .*$/m,''));
 const id='11111111-1111-4111-8111-111111111111';
 const row={id,state:'pending',email:'test@example.invalid',phone:'+972501234567',full_name:'Test',mail_count:0,invited_by:id,level:'read',expires_at:'2099-01-01T00:00:00.000Z'};
 let endpoint,requests=[],writes=[],created=[];
 const db={from(table){
  if(!allow&&table!=='profiles')throw Error('not authorized');
  return {eq(){return this},gt(){return this},or(){return this},lt(){return this},select(){return this},update(v){writes.push(v);return this},insert(v){writes.push(v);return this},maybeSingle(){return {data:table==='profiles'?{id,role,status:active?'active':'blocked',must_change_password:force}:row}}}
 },auth:{getUser:async()=>({data:{user:{id}}}),admin:{createUser(v){created.push(v);return {data:{user:{id}}}}}},rpc(){return {data:'read'}}};
 const deno={env:{get:n=>n==='SUPABASE_URL'?'https://example.invalid':'fixture'},serve:f=>endpoint=f};
 const fakeFetch=async (url,opts)=>{requests.push({url,body:JSON.parse(opts.body)});return new Response(JSON.stringify(mode==='closed'?{ok:false,error:'window_closed_use_template'}:{ok:true,id}),{status:mode==='closed'?409:200})};
 new Function('Deno','createClient','fetch',source)(deno,()=>db,fakeFetch);
 const post=async body=>{const res=await endpoint(new Request('https://example.invalid/',{method:'POST',headers:{authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify({id,...body})}));return [res.status,await res.json()]};
 return {post,requests,writes,created,row};
}
test('No delivery, account list or grants for non-admins, blocked admins or required password changes',async()=>{
 for(const input of [{role:'agent'},{active:false},{force:true}]){
  const h=handler(input);
  for(const action of ['list','prepare','cancel','permission','deliver'])assert.equal((await h.post({action}))[0],403);
  assert.equal(h.requests.length+h.writes.length+h.created.length,0)
 }
});
test('Personal WhatsApp produces only a draft; 077 checks phone and honors closed window',async()=>{
 const h=handler({allow:true,mode:'closed'});
 const body={action:'deliver',existing:false,channel:'personal',confirm:h.row.phone,request_id:h.row.id};
 const [code,out]=await h.post(body);assert.equal(code,200);assert.equal(out.delivery,'prepared');
 assert.equal(h.requests.length,0);assert.match(out.link,/^https:\/\/wa.me\/972501234567\?/);assert.doesNotMatch(out.link,/activate|password/);
 assert.equal((await h.post({...body,channel:'office',confirm:'+972501111111'}))[0],409);assert.equal(h.requests.length,0);
 assert.equal((await h.post({...body,channel:'office'}))[1].error,'window_closed_use_template');
 assert.equal(h.requests.length,1);assert.equal(h.requests[0].body.action,'send_direct');
});
test('Email link bound to its digest and ticket, never to a password',async()=>{
 const h=handler({allow:true});
 const [code,out]=await h.post({action:'deliver',existing:false,channel:'email',confirm:h.row.email});
 assert.equal(code,200);assert.equal(out.delivery,'accepted');assert.equal(h.requests.length,1);
 const secret=h.requests[0].body.text.split('#activate=')[1];
 assert.match(secret,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(h.writes).includes(secret));assert.equal(h.created.length,0);
 assert.equal(h.writes[0].token_hash,require('node:crypto').createHash('sha256').update(secret).digest('hex'));
 assert.equal((await h.post({action:'activate',token:secret,password:'short'}))[0],400);
 assert.equal((await h.post({action:'activate',token:secret,email:'different@example.invalid',password:'A-strong-test-password-12'}))[0],200);
 assert.equal(h.created[0].email,h.row.email);assert.equal(h.created[0].app_metadata.matrix_invite,h.row.id);
});
