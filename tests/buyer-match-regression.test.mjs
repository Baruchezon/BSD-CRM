import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as old from './fixtures/buyer-match-original/engine.js';
import * as fix from '../supabase/functions/match-suggestions-report/engine.js';
import {scoreAlert} from '../supabase/functions/_shared/alert-match.mjs';
import {sectorRelation} from '../supabase/functions/_shared/taxonomy.mjs';

const business={id:'b',business_number:'X1',field:'חנות צעצועים',city:'ירושלים',asking_price:100000,anon_display_name:'חנות צעצועים',anon_summary:'חנות צעצועים'};
const buyer={id:'x',requested_field:'צעצועים',requested_area:'ירושלים',budget:200000};
const calc=(l,b=business,ctx={})=>fix.scorePair(fix.profileBuyer(l),fix.profileBusiness(b),ctx);

test('original reproduces food-only false match; patched drops',()=>{const x={...buyer,requested_field:'קמעונאות מזון',budget:null};const oldScore=old.scorePair(old.profileBuyer(x),old.profileBusiness(business)); assert.ok(oldScore.score>=65); assert.equal(calc(x),null); console.log('baseline false match',oldScore.score)});
test('exact toys in Jerusalem stays high and explained',()=>{const x=calc(buyer);assert.ok(x.score>=75);assert.ok(x.why.some(s=>s.includes('צעצועים')));assert.equal(x.outreach_eligible,true)});
test('flexible food-only cross-sector remains exploratory',()=>{const x=calc({...buyer,requested_field:'קמעונאות מזון',notes:'פתוח לכל תחום'});assert.ok(x.score<60);assert.equal(x.outreach_eligible,false)});
test('missing budget has no positive score',()=>{const x=calc({...buyer,budget:null});assert.equal(x.how.find(x=>x.label==='תקציב מול מחיר').pts,0);assert.equal(x.outreach_block,'budget_review')});
test('explicit budget cannot be overwritten by flexible price',()=>{const x=calc({...buyer,budget:20000,notes:'פתוח להצעות'});assert.equal(x.outreach_block,'budget_review');assert.ok(x.score<=60)});
test('missing price and remote geography are not outreach',()=>{assert.equal(calc(buyer,{...business,asking_price:null}).outreach_block,'budget_review');assert.equal(calc({...buyer,requested_area:'חיפה'}).outreach_block,'location_review')});
test('existing match retained in history but never new candidate; undated distribution blocked',()=>{const d=fix.buildSuggestions({buyers:[buyer],businesses:[business],matches:[{id:'m',buyer_id:'x',business_id:'b'}]},{minScore:0});assert.equal(d.suggestions.length,0);assert.equal(d.already_matched[0].outreach_block,'existing_match');const e=fix.buildSuggestions({buyers:[buyer],businesses:[business],distributions:[{buyer_id:'x',business_id:'b'}]},{minScore:0});assert.equal(e.suggestions[0].outreach_block,'previous_distribution')});
test('taxonomy grocery→retail no relation; specific cafe does not match restaurant',()=>{assert.equal(sectorRelation({categories:['grocery'],subcategories:[]},{categories:['retail'],subcategories:['general_store']}).kind,'none');assert.notEqual(sectorRelation({categories:['food'],subcategories:['cafe']},{categories:['food'],subcategories:['restaurant']}).kind,'category')});
test('shared alert no null crash, food-only not sendable',()=>{const s={id:'s',status:'active',consent_general:true,categories:['grocery'],subcategories:['supermarket'],regions:['jerusalem'],budget_max:200000};const b={...business,taxonomy:{categories:['retail'],subcategories:['general_store'],regions:['jerusalem']}};const r=scoreAlert(s,b);assert.ok(!r||!r.sendable)});
test('shared alert unmapped subscriber is blocked (mapping_uncertain); missing budget/geo also blocked',()=>{
  const s={id:'s-unmapped',status:'active',consent_general:true,categories:['retail'],subcategories:['general_store'],regions:['jerusalem'],budget_max:200000};
  const b={...business,taxonomy:{categories:['retail'],subcategories:['general_store'],regions:['jerusalem']}};
  const r=scoreAlert(s,b);
  assert.equal(r.sendable,false);
  assert.equal(r.block_reason,'mapping_uncertain');
  assert.equal(scoreAlert({...s,budget_max:null},b).sendable,false);
  assert.equal(scoreAlert({...s,regions:[]},b).sendable,false);
});
test('shared alert explicitly mapped subscriber (lead_id/buyer_id/crm_lead_id) passes when hard criteria pass',()=>{
  const b={...business,taxonomy:{categories:['retail'],subcategories:['general_store'],regions:['jerusalem']}};
  for (const mapField of [{lead_id:'lead-1'},{buyer_id:'lead-2'},{crm_lead_id:'lead-3'}]) {
    const s={id:'s-mapped',...mapField,status:'active',consent_general:true,categories:['retail'],subcategories:['general_store'],regions:['jerusalem'],budget_max:200000};
    const r=scoreAlert(s,b,undefined,{matches:[]});
    assert.equal(r.sendable,true);
    assert.equal(r.block_reason,null);
  }
});
