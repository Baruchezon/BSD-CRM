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
const {discover,deliverySignal,snapshotEvents}=require('../js/buyer-review.js');
function scan(options){
 return discover({businesses:biz,rows:[],cards:[],reports:[],matches:[],events:[],logs:[],...options});
}
test('lead summary identifies a unique business even if the transfer view and matches are empty',()=>{
 const result=scan({events:[{text:'שלחתי לו מצגת של קפה אביב. את הדר הצפון הוא רק ביקש לבדוק',source:'סיכום בכרטיס הקונה'}]});
 assert.deepEqual(result.biz.map(b=>[b.id,b.kind,b.review]),[['b','narrative',false],['a','mention',true]]);
 assert.equal(result.biz[0].sent,null);
});
test('match and report agree on the same business, even when no structured send timestamp exists',()=>{
 const match={business_id:'a',status:'התאמה חדשה'};
 const results=scan({matches:[match],reports:[match],events:[{business:'a',source:'יומן דוח ההתאמה',text:'קיבל פרטים ראשונים. ממתינים לתגובה'}]});
 assert.equal(results.biz.length,1);assert.equal(results.biz[0].kind,'narrative');
 assert.equal(results.biz[0].evidence[0].source,'יומן דוח ההתאמה');
 assert.equal(new Set(results.biz[0].evidence.map(x=>x.source)).size,3);
});
test('do not treat an agreement, a negative, plans, a third party or a vague handoff as a verified delivery',()=>{
 for(const raw of ['נשלח לו הסכם על העסק','עדיין לא נשלח לו חומר','לא נשלח דבר לקונה בפעולה זו','קיבל את העסקה ממקור אחר','הועבר לטיפול הסוכן','נשלח לו חומר?','ביקש לקבל מידע','לא ידוע אם נשלחה מצגת','לא מצוין לאיזה עסק נשלחה המצגת','נשלח מידע לבעל העסק'])assert.equal(deliverySignal(raw),false,raw);
 for(const raw of ['קיבל פרטים ראשונים','נשלחה מצגת','העברתי לו את תקציר העסק','הלקוח קיבל דוחות','שלחתי לה את החומר','קיבל מידע ומצגת פיננסית על העסק'])assert.equal(deliverySignal(raw),true,raw);
 assert.equal(scan({matches:[{business_id:'a'}],events:[{text:'שלחתי לו מצגת'}]}).biz[0].review,true);
 assert.equal(scan({events:[{text:'העברתי לו חומר על הדר הצפון וקפה אביב'}]}).unresolved.length,1);
});
test('only a snapshot linked to this buyer by match and business may supply a send date',()=>{
 const r={business_id:'a',snapshot:{buyers:[{match_id:'own',material_sent_at:'2026-12-01'},{match_id:'other',material_sent_at:'2026-12-12'}]}};
 const events=snapshotEvents([r,{...r,business_id:'b'},{...r,deleted_at:'2026-12-15'}],new Map([['own','a']]));
 assert.equal(events.length,1);
 const row=scan({events}).biz[0];assert.equal(row.kind,'sent');assert.equal(row.sent,'2026-12-01');
});
test('report-only match, manual confirmation and explicit refusal remain distinct',()=>{
 const reports=[{business_id:'a',status:'התאמה חדשה'}];
 assert.equal(scan({reports}).biz[0].review,true);
 const verified=scan({reports,events:[{manualId:'a',text:'confirmed',source:'אישור ידני בכרטיס'}]}).biz[0];
 assert.equal(verified.kind,'confirmed');assert.equal(verified.sent,null);
 const conflict=scan({reports,events:[{business:'a',text:'קיבל מצגת. עדיין לא נשלח חומר'}]}).biz[0];
 assert.equal(conflict.review,true);
});
const {indexMatches,matchList}=require('../js/buyer-review.js');
test('buyer list includes matches absent from the report, keyed by IDs with the actual match status',()=>{
 const m={id:'m1',buyer_id:'first',business_id:'a',status:'הקונה לא מעוניין'};
 const second={id:'m2',buyer_id:'second',business_id:'b',status:'התאמה חדשה'};
 const index=indexMatches({matches:[m,second,{...m,id:'broker',counterparty_type:'broker'}],reports:[{...m,status:'התאמה חדשה'}]},biz);
 assert.equal(index.get('first').length,1);
 assert.equal(index.get('first')[0].status,m.status);
 assert.equal(index.get('second')[0].business_name,b.internal_name);
 const list=matchList(index.get('second'));
 assert.match(list,/match-detail.html\?id=m2/);assert.doesNotMatch(list,/m1|הדר הצפון/);
 assert.match(matchList([{...m,business_name:'<img>'}]),/&lt;img&gt;/);
});
test('a mismatched business for the same match ID is never shown',()=>{
 const m={id:'m',business_id:'a',buyer_id:'buyer'};
 assert.throws(()=>indexMatches({matches:[m],reports:[{...m,business_id:'b'}]},biz),/פרטי ההתאמה/);
});
test('named outreach uses only selected labels and the first name',()=>{
 const t=draft('אורי  כהן',[{label:'קפה אביב'},{label:'העסק השני'},{label:'הדר הצפון'}]);
 assert.match(t,/היי אורי, מה שלומך/);assert.match(t,/שלחתי לך בזמנו את הפרטים על קפה אביב, העסק השני והדר הצפון/);
 assert.doesNotMatch(t,/כהן|אורי  /);assert.match(t,/אשמח לעזור/);
});
test('a transfer without a match is selectable and duplicates are collapsed',()=>{
 const rows=[{business_id:'id',sent_at:'2026-01-02'},{business_id:'id',sent_at:'2026-01-07'}];
 const html=matchList([],rows,new Map([['id',{internal_name:'קפה אביב'}]]),0);
 assert.equal(html.match(/data-br-pick/g).length,1);assert.match(html,/קפה אביב/);
});
