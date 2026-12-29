import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import * as engine from '../supabase/functions/match-suggestions-report/engine.js';
import { scoreAlert } from '../supabase/functions/_shared/alert-match.mjs';
import { applySharedGate, statedBudgetFromCorrespondence, businessesWithUnmappedMatches } from '../supabase/functions/_shared/recommendation-gate.mjs';

test('D1: league/food up to score 64 stays review only (never outreach_eligible)', () => {
  const biz = { id: 'b-cafe', business_number: 'T-1', field: 'בית קפה', city: 'תל אביב', asking_price: 400000, anon_display_name: 'בית קפה', anon_summary: 'בית קפה' };
  const buyer = { id: 'l-rest', requested_field: 'מסעדה', requested_area: 'תל אביב', budget: 500000 };
  const r = engine.scorePair(engine.profileBuyer(buyer), engine.profileBusiness(biz));
  assert.ok(r !== null);
  assert.ok(r.score <= 64, 'league/food score capped at 64');
  assert.equal(r.outreach_eligible, false);
  assert.equal(r.outreach_block, 'sector_review');
  assert.equal(r.review, true);
});

test('D2: unverified floor is rejected; documented verified budget/profit criteria are applied', () => {
  const st1 = statedBudgetFromCorrespondence('במספרים גבוהים מארבעה–חמישה מיליון');
  assert.equal(st1?.kind, 'unverified_floor_rejected');
  const st2 = statedBudgetFromCorrespondence('מעל 4–5 מיליון ₪, כנראה יותר');
  assert.equal(st2?.kind, 'unverified_floor_rejected');

  const buyer = {
    id: '00000000-0000-4000-8000-0000000000a1',
    client_number: 'SYN-BUYER-A',
    full_name: 'Synthetic Buyer A',
    requested_field: 'ייבוא והפצה',
    requested_area: 'מרכז',
    budget: null,
    requested_profit: 2000000,
    verified_budget_max: 20000000,
    financing_capacity: 'מעל 4–5 מיליון ₪, כנראה יותר',
    notes: 'מדבר במספרים גבוהים מארבעה–חמישה מיליון',
  };
  const biz = { id: 'b-imp', field: 'ייבוא והפצה', city: 'חיפה', asking_price: 4000000, operating_profit: 1000000, anon_display_name: 'יבוא', anon_summary: 'יבוא והפצה' };
  const bp = engine.profileBuyer(buyer);
  assert.equal(bp.budget?.hi, 20000000, 'documented purchase budget ceiling is 20M');
  assert.equal(bp.budget?.source, 'explicit_verified');
  assert.equal(bp.budgetCriterionMissing, false);
  assert.equal(bp.verifiedExplicit, true);
  const r = engine.scorePair(bp, engine.profileBusiness(biz));
  assert.ok(r !== null);
  assert.equal(r.outreach_eligible, false);
  assert.ok(!r.gate_blocks.includes('explicit_criterion_missing'));
  assert.ok(r.gate_blocks.includes('profit_review'), 'operating profit 1M is below documented minimum 2M');

  const bizOk = { id: 'b-imp-ok', field: 'ייבוא והפצה', city: 'חיפה', asking_price: 10000000, operating_profit: 3000000, anon_display_name: 'יבוא', anon_summary: 'יבוא והפצה' };
  const ok = engine.scorePair(engine.profileBuyer(buyer), engine.profileBusiness(bizOk));
  assert.ok(ok !== null);
  assert.ok(!ok.gate_blocks.includes('profit_review'));
  assert.ok(!ok.gate_blocks.includes('explicit_criterion_missing'));

  const bizOver = { id: 'b-imp-over', field: 'ייבוא והפצה', city: 'חיפה', asking_price: 25000000, operating_profit: 3000000, anon_display_name: 'יבוא', anon_summary: 'יבוא והפצה' };
  const over = engine.scorePair(engine.profileBuyer(buyer), engine.profileBusiness(bizOver));
  assert.equal(over.outreach_eligible, false);
  assert.ok(over.gate_blocks.includes('budget_review'), 'asking price above 20M exceeds documented budget');
});

test('D3: explicit budget/profit/sector override inferred notes', () => {
  const buyer = {
    id: 'l-exp',
    requested_field: 'ייבוא והפצה',
    requested_area: 'מרכז',
    budget: 20000000,
    requested_profit: 2000000,
    notes: 'פתוח לכל תחום, אולי מסעדה בתקציב 500 אלף',
  };
  const bizLowProfit = { id: 'b1', field: 'ייבוא והפצה', city: 'תל אביב', asking_price: 10000000, operating_profit: 1000000, anon_display_name: 'יבוא', anon_summary: 'יבוא' };
  const r1 = engine.scorePair(engine.profileBuyer(buyer), engine.profileBusiness(bizLowProfit));
  assert.equal(r1.outreach_eligible, false);
  assert.ok(r1.gate_blocks.includes('profit_review'));

  const bizOk = { id: 'b2', field: 'ייבוא והפצה', city: 'תל אביב', asking_price: 10000000, operating_profit: 3000000, anon_display_name: 'יבוא', anon_summary: 'יבוא' };
  const r2 = engine.scorePair(engine.profileBuyer(buyer), engine.profileBusiness(bizOk));
  assert.equal(r2.outreach_eligible, true);
});

test('D4: 11 matches missing buyer_id force safe review (unmapped_match_review) without guessing or deleting', () => {
  const matches = [
    { id: 'm-null-1', buyer_id: null, business_id: 'b-target' },
  ];
  const s = businessesWithUnmappedMatches(matches);
  assert.ok(s.has('b-target'));

  const biz = { id: 'b-target', field: 'צעצועים', city: 'ירושלים', asking_price: 100000, anon_display_name: 'צעצועים', anon_summary: 'צעצועים' };
  const buyer = { id: 'l-clean', requested_field: 'צעצועים', requested_area: 'ירושלים', budget: 200000 };
  const res = engine.buildSuggestions({ buyers: [buyer], businesses: [biz], matches }, { minScore: 0 });
  assert.equal(res.stats.unmapped_matches_count, 1);
  assert.equal(res.suggestions.length, 1);
  assert.equal(res.suggestions[0].outreach_eligible, false);
  assert.equal(res.suggestions[0].outreach_block, 'unmapped_match_review');
  assert.equal(matches.length, 1, 'original match row is never deleted');
  assert.equal(matches[0].buyer_id, null, 'buyer_id is never guessed');
});

test('D5: business-advisor isolated copy is wired to applySharedGate and excludes test records', () => {
  const src = fs.readFileSync(new URL('../supabase/functions/business-advisor/index.ts', import.meta.url), 'utf8');
  assert.ok(src.includes('import { applySharedGate, isTestOrTraining } from "../_shared/recommendation-gate.mjs"'));
  assert.ok(src.includes('applySharedGate({'));
  assert.ok(src.includes('isTestOrTraining(b)'));
  // Simulate gate call for public anonymous finder visitor
  const g = applySharedGate({
    business: { id: 'b1', asking_price: 200000 },
    subscriber: null,
    subscriberPath: true,
    sectorKind: 'same',
    budget: { source: 'field', hi: 300000, lo: 0 },
    price: 200000,
    geoOk: true,
  });
  assert.equal(g.outreach_eligible, false);
  assert.equal(g.outreach_block, 'mapping_uncertain');
  assert.equal(g.review, true);
});
