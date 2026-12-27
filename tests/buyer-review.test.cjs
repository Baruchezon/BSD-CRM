const test=require('node:test');
const assert=require('node:assert/strict');
const {intent,analyse,history,draft,combine}=require('../js/buyer-review.js');
const a={id:'a',internal_name:'הדר הצפון',business_number:'312',safe:'המאפייה'};
const b={id:'b',internal_name:'קפה אביב',business_number:'313',safe:'בית הקפה'};
const biz=[a,b];
test('specific refusal and time to think are separate, never guessed from unrelated notes',()=>{
 for(const phrase of ['לא מעוניין','לא מעונין','לא מעוניינת','לא מעניין אותו','לא מעניין אותי','לא מענין','לא רלוונטי','לא מתאים לו']){
   assert.equal(intent(phrase),'no',phrase);
   const r=analyse(biz,[{text:'בדקתי את הדר הצפון, זה '+phrase+'. לגבי קפה אביב תן לי לחשוב ואחזור אליך'}]);
   assert.equal(r.findings.get('a').kind,'no');assert.equal(r.findings.get('b').kind,'wait');
 }
 const u=analyse(biz,[{text:'לא מעניין אותי'},{text:'הדר הצפון וקפה אביב לא מתאימים'}]);
 assert.equal(u.findings.size,0);assert.equal(u.unknown.length,2);
 assert.equal(intent('האם לא מעוניין?'),'');
 assert.equal(intent('לא אמר שהוא לא מעוניין'),'');
});
test('qualified match response, unambiguous number and explicit newer reconsideration',()=>{
 const no={business:'b',text:'לא רוצה להתקדם',at:'2026-02-01'};
 const r=analyse(biz,[no,{text:'העסק 312 לא מעניין',at:'2026-02-02'},{text:'לגבי קפה אביב שינה את דעתו',at:'2026-03-02'}]);
 assert.equal(r.findings.get('a').kind,'no');assert.equal(r.findings.get('b').kind,'yes');
 assert.equal(analyse(biz,[{text:'עסק 1312 לא מתאים'}]).findings.size,0);
});
test('only personal confirmation and positive 077 receipts count, multi business and repeat followups',()=>{
 const l={id:'1',channel:'054',business_ids:['a','b'],decision:'confirmed',body:'first'};
 const logs=[l,{...l,id:'2',decision:null},{...l,id:'3',decision:'cancelled'},
  {...l,id:'4',channel:'077',business_ids:['b']},{...l,id:'5',channel:'077'}];
 const api=[{client_request_id:'4',direction:'outbound',status:'read',message_text:'מה דעתך על קפה אביב?'},
  {client_request_id:'5',direction:'outbound',status:'failed'},
  {direction:'outbound',status:'accepted',message_text:'מה דעתך על הדר הצפון?'}];
 const r=history(biz,logs,api,[]);
 assert.equal(r.pending.length,1);assert.equal(r.byBusiness.get('a').filter(h=>h.success).length,1);
 assert.equal(r.byBusiness.get('b').filter(h=>h.success).length,2);
 for(const status of ['accepted','failed','refused','uncertain','sending','simulated']){
   assert.equal(history(biz,[logs[3]],[{...api[0],status}],[]).byBusiness.get('b')[0].success,false);
 }
});
test('legacy history needs an actual send and unique reference, without inferring from an opening',()=>{
 const body='מה דעתך על קפה אביב?';
 const r=history(biz,[],[{direction:'inbound',status:'received',message_text:body}],
  [{confirmed_sent:false,message_text:body},{confirmed_sent:true,message_text:body},{confirmed_sent:true,message_text:'מה דעתך על קפה אביב והדר הצפון?'}]);
 assert.equal(r.unlinked.length,1);assert.equal(r.byBusiness.get('b').length,1);assert.equal(r.byBusiness.get('a').length,0);
});
test('latest transfer across linked cards, anonymous message, thinking and repeat wording',()=>{
 assert.equal(combine([{business_id:'a',sent_at:'2026-01-02'},{business_id:'a',sent_at:'2026-02-01'}])[0].sent_at,'2026-02-01');
 assert.equal(draft('דן',[]),'');
 const text=draft('דן',biz.map(b=>({label:b.safe})));
 for(const part of ['היי דן','המאפייה','בית הקפה','ברוך'])assert.ok(text.includes(part));
 assert.doesNotMatch(text,/הדר הצפון|קפה אביב|312/);
 assert.match(draft('דן',[{label:a.safe,kind:'wait'}]),/לחשוב/);
 assert.match(draft('דן',[{label:a.safe,again:true}]),/יש חדש/);
});
test('legacy 077 mirror in manual log never becomes an extra personal confirmation',()=>{
 const text='מה דעתך על קפה אביב?';
 const r=history(biz,[],[{direction:'outbound',status:'read',message_text:text}],
   [{confirmed_sent:true,template_key:'api:text',message_text:text}]);
 assert.deepEqual(r.byBusiness.get('b').map(x=>x.channel),['077']);
});
