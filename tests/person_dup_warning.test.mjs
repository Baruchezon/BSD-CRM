// 06.12.2026 - permanent NON-BLOCKING duplicate warning (Baruch). Covers the shared guard in js/dedupeCheckModule.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../js/dedupeCheckModule.js', import.meta.url), 'utf8');
const migration = fs.readFileSync(new URL('../supabase/migrations/20261206102000_person_duplicate_warning.sql', import.meta.url), 'utf8');

function setup({ rpcData = [], rpcError = null } = {}) {
  const store = {};
  const buttons = {};
  const calls = { rpc: [], nav: null };
  const overlay = {
    style: {}, removed: false, dir: '', setAttribute() {},
    remove() { this.removed = true; },
    querySelectorAll(sel) {
      if (sel === '[data-act]') return ['open', 'continue', 'ignore'].map(a => ({ getAttribute: () => a, addEventListener: (t, fn) => { buttons[a] = fn; } }));
      return [];
    }
  };
  Object.defineProperty(overlay, 'innerHTML', { set(html) { this.html = html; }, get() { return this.html; } });
  const document = { createElement: () => overlay, body: { appendChild() {} }, addEventListener() {}, removeEventListener() {} };
  const sandbox = {
    document, esc: s => String(s ?? ''),
    sessionStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    window: { location: { set href(v) { calls.nav = v; } }, supabaseClient: { rpc: async (n, a) => { calls.rpc.push([n, a]); return { data: rpcError ? null : rpcData, error: rpcError }; } } },
    setTimeout, clearTimeout
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(source + '\nthis.__api = { bsdGuardPersonSave, bsdWarnCardDuplicates, bsdDupCardUrl, bsdFindPersonDuplicates };', sandbox);
  return { api: sandbox.__api, buttons, calls, overlay, store, sandbox };
}
const match = { table: 'leads', id: 'L1', kind: 'buyer', name: 'Existing', phone: '0541112222', number: 'BSD-C-1', status: 'חדש', match_level: 'phone', is_archived: false };
const spec = { table: 'leads', id: null, kind: 'buyer', fields: { full_name: 'New', phone: '054-111-2222' } };
const tick = () => new Promise(r => setTimeout(r, 5));

test('no match: saves without any dialog', async () => {
  const t = setup({ rpcData: [] });
  const r = await t.api.bsdGuardPersonSave(spec);
  assert.deepEqual({ ...r }, { proceed: true, override: null });
});
test('rpc error never blocks a save', async () => {
  const t = setup({ rpcError: { message: 'x' } });
  assert.equal((await t.api.bsdGuardPersonSave(spec)).proceed, true);
});
test('dialog shows Hebrew title and all three buttons; continue saves with an override note', async () => {
  const t = setup({ rpcData: [match] });
  const p = t.api.bsdGuardPersonSave(spec);
  await tick();
  for (const label of ['כבר קיים כרטיס כזה', 'לפתוח את הכרטיס המקורי', 'להמשיך בכל זאת', 'להתעלם']) assert.ok(t.overlay.html.includes(label), label);
  t.buttons.continue();
  const r = await p;
  assert.equal(r.proceed, true);
  assert.ok(r.override.includes('leads:L1'));
});
test('open navigates to the original card and does not save', async () => {
  const t = setup({ rpcData: [match] });
  const p = t.api.bsdGuardPersonSave(spec);
  await tick(); t.buttons.open();
  const r = await p;
  assert.equal(r.proceed, false); assert.equal(r.opened, true);
  assert.equal(t.calls.nav, 'leads.html?open=L1');
});
test('ignore keeps editing (no save) and does not nag again for the same pair in the session', async () => {
  const t = setup({ rpcData: [match] });
  const p = t.api.bsdGuardPersonSave(spec);
  await tick(); t.buttons.ignore();
  const r = await p;
  assert.equal(r.proceed, false); assert.equal(r.ignored, true);
  const again = await t.api.bsdGuardPersonSave(spec);   // second click on save: no dialog, goes through
  assert.equal(again.proceed, true);
});
test('edit with unchanged identifying fields does not even call the check', async () => {
  const t = setup({ rpcData: [match] });
  const r = await t.api.bsdGuardPersonSave({ table: 'leads', id: 'X', kind: 'buyer', fields: { full_name: 'A', phone: '1' }, original: { full_name: 'a', phone: '1' } });
  assert.equal(r.proceed, true); assert.equal(t.calls.rpc.length, 0);
});
test('card open warns once per pair per session', async () => {
  const t = setup({ rpcData: [match] });
  const p = t.api.bsdWarnCardDuplicates({ table: 'leads', id: 'X', kind: 'buyer', fields: { phone: '0541112222' } });
  await tick(); t.buttons.ignore(); await p;
  t.overlay.html = ''; 
  await t.api.bsdWarnCardDuplicates({ table: 'leads', id: 'X', kind: 'buyer', fields: { phone: '0541112222' } });
  assert.equal(t.overlay.html, '');
});
test('card urls per table', () => {
  const t = setup();
  assert.equal(t.api.bsdDupCardUrl({ table: 'businesses', id: 'B' }), 'businesses.html?open=B');
  assert.equal(t.api.bsdDupCardUrl({ table: 'brokers', id: 'K' }), 'brokers.html?open=K');
});
test('migration is additive, non-blocking and never raises BSD01', () => {
  assert.ok(!/BSD01/.test(migration.replace(/--.*$/gm, '')));
  assert.ok(!/DROP\s+TABLE|DROP\s+COLUMN|DELETE\s+FROM|TRUNCATE/i.test(migration.replace(/--.*$/gm, '')));
  assert.ok(/EXCEPTION WHEN OTHERS THEN\s+RETURN NEW/.test(migration));
});
