import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSuggestions,profileBusiness,profileBuyer,scorePair,scopeBusinessesForAgent} from '../supabase/functions/match-suggestions-report/engine.js';

const business = {id:'a',field:'שירותי אמבולנסים',city:'קריית מלאכי',address:'אילת 3',asking_price:700000};
const buyer = {id:'b',requested_field:'אמבולנס',budget:800000,requested_area:'קרית מלאכי'};
const score = (b,z) => scorePair(profileBuyer(b), profileBusiness(z));
test('medical transport is specific, unrelated activities cannot become exact',()=>{
  const z = {...business,short_description:'העברת חולים, תחבורה, ליד מספרה ומסעדה'};
  assert.deepEqual([...profileBusiness(z).sectors.keys()],['ambulance']);
  assert.ok(score(buyer,z).score>=75);
  assert.ok((score({...buyer,requested_field:'הסעות'},z)?.score??0)<75);
  assert.ok(!score({...buyer,requested_field:'מספרה'},z));
});
test('address supplements a missing city, street cannot replace the city',()=>{
  const z = profileBusiness({field:'מוסך ואבזור רכב',city:'שילת',address:'גלבוע 8',notes:'חלות הוראות'});
  assert.equal(z.region,'shfela');
  assert.deepEqual([...z.sectors.keys()],['automotive']);
  assert.equal(profileBusiness({address:'אילת 3, קריית מלאכי'}).region,'south');
  assert.equal(profileBusiness({address:'ירושלים 21'}).region,null);
  assert.equal(profileBusiness({city:'רודוס',region:'דרום מזרח'}).region,'greece');
});
test('explicit city constraint within a region',()=>{
  assert.ok(score({...buyer,requested_area:'רק באשדוד'},business).score<=60);
  assert.ok(score({...buyer,notes:'לא בקריית מלאכי',requested_area:'כל הארץ'},business).rejected);
});
test('research corroborates business description and stays private',()=>{
  const z={...business,anon_summary:'שירות רפואי',pre_research:'פעילות העסק: אמבולנסים\nמתחרים: מאפיה', market_research_brief:'השערה לא מאומתת: מסעדה'};
  assert.deepEqual([...profileBusiness(z).researched],['ambulance']);
  const [limited] = scopeBusinessesForAgent([z],{a:'anonymous'});
  assert.equal(limited.pre_research,null);
  assert.equal(limited.market_research_brief,null);
  assert.equal(profileBusiness(limited).researched.size,0);
  assert.ok(!JSON.stringify(score(buyer,z)).includes('מתחרים'));
});
test('large notes retain end-of-text exclusions in both directions',()=>{
  const notes='פגישה ראשונה עם הלקוח. '.repeat(4400)+' לא אמבולנסים';
  const r=buildSuggestions({buyers:[{...buyer, notes},buyer],businesses:[business]});
  assert.equal(r.rejected.length,1);assert.equal(r.suggestions.length,1);
});
test('existing matches do not claim there is no match yet',()=>{
  const r=buildSuggestions({buyers:[{...buyer,notes:'מתעניין בעסק BSD-B-1234'}],businesses:[{...business,business_number:'BSD-B-1234'}],matches:[{buyer_id:'b',business_id:'a'}]});
  assert.equal(r.suggestions.length,0);
  assert.equal(r.already_matched.length,1);
  assert.doesNotMatch(r.already_matched[0].why.join(' '),/לא נפתחה התאמה/);
});
