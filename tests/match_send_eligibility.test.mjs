import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { scoreAlert } from '../supabase/functions/_shared/alert-match.mjs';
import { sectorRelation } from '../supabase/functions/_shared/taxonomy.mjs';

const ROOT = new URL('../supabase/functions', import.meta.url);

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, acc);
    else if (/\.(ts|mjs|js)$/.test(name)) acc.push(path);
  }
  return acc;
}

test('every function that imports alert-match or taxonomy is mapped', () => {
  const files = walk(ROOT.pathname);
  const importers = [];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    if (/alert-match\.mjs|taxonomy(?:-v1)?\.(?:mjs|json)/.test(src)) importers.push(file.replace(ROOT.pathname + '/', ''));
  }
  importers.sort();
  assert.deepEqual(importers, [
    '_shared/alert-match.mjs',
    '_shared/invite-prefill-keys.mjs',
    '_shared/taxonomy.mjs',
    'business-advisor/finder.mjs',
    'business-advisor/index.ts',
    'business-alert-admin/index.ts',
    'business-alert-signup/email.mjs',
    'business-alert-signup/logic.mjs',
  ]);
});

test('stricter taxonomy and alert gate do not widen send eligibility', () => {
  assert.equal(sectorRelation({ categories: ['grocery'], subcategories: [] }, { categories: ['retail'], subcategories: ['general_store'] }).kind, 'none');
  assert.equal(sectorRelation({ categories: ['grocery'], subcategories: [] }, { categories: ['retail'], subcategories: [] }).kind, 'none');

  const business = {
    id: 'biz-toy',
    field: 'חנות צעצועים',
    city: 'ירושלים',
    region: 'ירושלים והסביבה',
    asking_price: 100000,
    taxonomy: { categories: ['retail'], subcategories: ['general_store'], regions: ['jerusalem'] },
  };
  const unmapped = scoreAlert({
    id: 's-unmapped', status: 'active', consent_general: true,
    categories: ['grocery'], subcategories: ['supermarket'], regions: ['jerusalem'], budget_max: 200000,
  }, business);
  assert.ok(!unmapped || unmapped.sendable === false);

  const mappedGrocery = scoreAlert({
    id: 's-mapped', lead_id: 'lead-1', status: 'active', consent_general: true,
    categories: ['grocery'], subcategories: ['supermarket'], regions: ['jerusalem'], budget_max: 200000,
  }, business, undefined, { matches: [] });
  assert.ok(!mappedGrocery || mappedGrocery.sendable === false);

  const missingBudget = scoreAlert({
    id: 's-mapped', lead_id: 'lead-1', status: 'active', consent_general: true,
    categories: ['food'], subcategories: ['bakery'], regions: ['haifa'],
  }, {
    id: 'biz-bakery', field: 'מאפייה', city: 'חיפה', region: 'חיפה והקריות', asking_price: 1000000,
    taxonomy: { categories: ['food'], subcategories: ['bakery'], regions: ['haifa'] },
  }, undefined, { matches: [] });
  assert.equal(missingBudget.sendable, false);
  assert.equal(missingBudget.budget_points, 0);

  const previouslySendable = scoreAlert({
    id: 's-mapped', lead_id: 'lead-1', status: 'active', consent_general: true,
    interests: ['מזון'], region: 'חיפה והקריות', budget_min: 1000000, budget_max: 1000000,
  }, {
    id: 'biz-1', field: 'מאפייה', city: 'חיפה', region: 'חיפה והקריות', asking_price: 1100000,
  }, undefined, { matches: [] });
  assert.equal(previouslySendable.sendable, true);

  const adminSrc = readFileSync(new URL('../supabase/functions/business-alert-admin/index.ts', import.meta.url), 'utf8');
  assert.match(adminSrc, /sendGate\(settings, stored\)/);
  const signupSrc = readFileSync(new URL('../supabase/functions/business-alert-signup/logic.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(signupSrc, /sendable:\s*true/);
});
