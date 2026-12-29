import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { readAll, parseSelection, selectRecords, visiblePhones } from '../supabase/functions/match-suggestions-report/selection.js';

const buyer = {
  id: '11111111-1111-4111-8111-111111111111',
  full_name: 'Synthetic Buyer A',
  type: 'buyer',
  requested_field: 'מסעדה',
  requested_area: 'חיפה',
  budget: 800000,
  crm_stage: null,
  status: 'חדש',
};
const business = {
  id: '22222222-2222-4222-8222-222222222222',
  internal_name: 'Synthetic Restaurant A',
  field: 'מסעדה',
  city: 'חיפה',
  asking_price: 650000,
  listing_status: 'active',
  crm_stage: null,
};

function makeHarness({ historyError = false } = {}) {
  const writes = [];
  const network = [];
  const tables = {
    leads: [buyer],
    businesses: [business],
    matches: [],
    anon_distributions: [{ buyer_id: null, business_id: business.id, sent_at: null, created_at: null }],
    record_notes: [],
    phone_calls: [],
  };
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'admin' } } }) },
    from(table) {
      const api = {
        select() { return api; },
        eq() { return api; },
        or() { return api; },
        is() { return api; },
        not() { return api; },
        in() { return api; },
        order() { return api; },
        insert(row) { writes.push({ table, op: 'insert', row }); return api; },
        update(row) { writes.push({ table, op: 'update', row }); return api; },
        upsert(row) { writes.push({ table, op: 'upsert', row }); return api; },
        delete() { writes.push({ table, op: 'delete' }); return api; },
        maybeSingle: async () => {
          if (table === 'profiles') return { data: { role: 'admin', status: 'active', can_use_ai_match: false } };
          if (table === 'reports_config') return { data: { enabled: true, recipient_email: 'reports@example.test' } };
          return { data: null };
        },
        range: async (a, c) => {
          if (historyError && (table === 'matches' || table === 'anon_distributions')) return { data: [], error: { message: 'history unavailable' } };
          return { data: (tables[table] || []).slice(a, c + 1), error: null };
        },
      };
      return api;
    },
    rpc: async () => ({ data: 'full', error: null }),
  };
  return { client, writes, network, tables };
}

async function loadHandler(harness) {
  let handler;
  let src = readFileSync(new URL('../supabase/functions/match-suggestions-report/index.ts', import.meta.url), 'utf8').replace(/^import .*;$/gm, '');
  src = stripTypeScriptTypes(src);
  const engine = await import('../supabase/functions/match-suggestions-report/engine.js');
  const context = {
    ...engine,
    readAll,
    parseSelection,
    selectRecords,
    visiblePhones,
    createClient: () => harness.client,
    Deno: { env: { get: () => 'test-key' }, serve: h => { handler = h; } },
    Response,
    Date,
    fetch: async (url) => {
      harness.network.push(String(url));
      throw new Error('network blocked in offline tests');
    },
  };
  vm.runInNewContext(src, context);
  return handler;
}

async function invoke(handler, body) {
  const response = await handler(new Request('https://test/', {
    method: 'POST',
    headers: { Authorization: 'Bearer test' },
    body: JSON.stringify(body),
  }));
  return { status: response.status, data: await response.json() };
}

function assertNoSideEffects(harness) {
  assert.deepEqual(harness.writes, []);
  assert.deepEqual(harness.network, []);
}

test('normal request is read-only and does not send', async () => {
  const harness = makeHarness();
  const handler = await loadHandler(harness);
  const { status, data } = await invoke(handler, {});
  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.emailed, false);
  assert.equal(data.dry_run, false);
  assert.ok(Array.isArray(data.suggestions));
  assert.ok(Array.isArray(data.needs_review));
  assert.ok(Array.isArray(data.excluded));
  assert.equal(data.suggestions.length, 0, 'unmapped undated distribution is review, not a recommendation');
  assert.ok(data.needs_review.length >= 1);
  assertNoSideEffects(harness);
});

test('dry_run blocks send on a normal dry run', async () => {
  const harness = makeHarness();
  const handler = await loadHandler(harness);
  const { status, data } = await invoke(handler, { dry_run: true });
  assert.equal(status, 200);
  assert.equal(data.dry_run, true);
  assert.equal(data.emailed, false);
  assertNoSideEffects(harness);
});

test('dry_run with send_email=true still sends nothing', async () => {
  const harness = makeHarness();
  const handler = await loadHandler(harness);
  const { status, data } = await invoke(handler, { dry_run: true, send_email: true });
  assert.equal(status, 200);
  assert.equal(data.dry_run, true);
  assert.equal(data.emailed, false);
  assertNoSideEffects(harness);
});

test('history load failure marks pairs needs-review and never as matches', async () => {
  const harness = makeHarness({ historyError: true });
  const handler = await loadHandler(harness);
  const { status, data } = await invoke(handler, { dry_run: true });
  assert.equal(status, 200);
  assert.equal(data.suggestions.length, 0);
  assert.ok((data.needs_review || []).every(row => row.outreach_eligible === false));
  assertNoSideEffects(harness);
});

test('HEAD handler keeps crm_stage null restriction and selected lead fields', () => {
  const src = readFileSync(new URL('../supabase/functions/match-suggestions-report/index.ts', import.meta.url), 'utf8');
  assert.match(src, /\.is\('crm_stage', null\)/);
  assert.match(src, /requested_profit/);
  assert.match(src, /intake_conversation_summary/);
  assert.match(src, /dry_run/);
  assert.doesNotMatch(src, /\.(insert|update|upsert|delete)\(/);
});
