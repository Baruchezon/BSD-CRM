const assert=require('node:assert/strict');
const f=require('../js/followup-center.js');
assert.equal(f.localPhone('+972 54 1234567'),'0541234567');
assert.equal(f.localPhone('00972-52-1234567'),'0521234567');
assert.equal(f.localPhone('+972 (0)77 1234567'),'0771234567');
assert.equal(f.localPhone('03-1234567'),'031234567');
assert.equal(f.localPhone('+33 6 12345678'),'');
assert.equal(f.localPhone('0501234'),'');
assert.equal(f.localPhone('0521234567 ext 1'),'');
assert.equal(f.normPhone('0541234567'),'972541234567');
assert.equal(f.normPhone('+972541234567'),'972541234567');
const lead=f.lead({id:'abc',full_name:'עזר אלישע (צעצועים)',phone:'+972521234567',type:'seller',created_at:'2026-12-19',agreement_status:'אין הסכם'});
const biz=f.business({id:'abc',seller_id:'abc',owner_name:'עזר אלישע (צעצועים)',owner_phone:'0521234567',internal_name:'צעצועים',agreement_status:'נשלח הסכם לחתימה',created_at:'2026-12-22'});
const other=f.lead({id:'def',full_name:'לקוח אחר',phone:'0521234567',type:'buyer',created_at:'2026-12-20'});
let all=f.canonicalRows([lead,biz,other]);assert.equal(all.length,2);
const r=all.find(x=>x.id==='abc');assert.equal(r.table,'businesses');assert.equal(r.name,'עזר אלישע');assert.equal(r.leadCreatedAt,'2026-12-19');assert.equal(r.members.length,2);assert(f.isPending(r));assert.equal(f.sentDate(r,new Map([['leads:abc',{sent_at:'2026-12-22T10:00:00Z'}]])),'2026-12-22T10:00:00Z');
const id2=f.lead({...lead,id:'new',full_name:'אותו אדם',phone:'0501234567'});const id3=f.business({...biz,id:'biz2',seller_id:'new',owner_name:'אותו אדם',owner_phone:'+972501234567'});
assert.equal(f.canonicalRows([id2,id3]).length,1);
assert.equal(f.canonicalRows([id2,{...id2,id:'different',name:'אותו אדם',phone:'0509876543'}]).length,2);
console.log('PASS: linked identity, current agreement, lead intake date, separate people on shared phone, local/mobile/landline/foreign/invalid numbers');


assert.equal(f.signedDate(r,new Map([['businesses:abc',{signed_at:'2026-12-24T10:00:00Z'}]])),'2026-12-24T10:00:00Z');
assert.equal(f.signedDate(r,new Map()),null);
const dualRole=f.lead({id:'buyer2',full_name:'עזר אלישע (צעצועים)',phone:'0521234567',type:'buyer'});
assert.equal(f.canonicalRows([lead,biz,dualRole]).length,2);
assert.equal(f.isPending({...r,agreement_status:'יש הסכם חתום'}),false);
