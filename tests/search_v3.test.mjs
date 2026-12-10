// 10.12.2026: list searches - every word in any order, Hebrew-normalized, phone in any form.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../js/bsd-search.js', import.meta.url), 'utf8'), ctx);
const S = ctx.BSDSearch;

test('names: reversed order, double spaces, name + city', () => {
  assert.ok(S.listMatch('רוזנברג ניתאי', ['ניתאי רוזנברג (הייטק)']));
  assert.ok(S.listMatch('יוסי צענווריט', ['יוסי  צענווריט']));
  assert.ok(S.listMatch('ליאל לוי', ['ליאל  לוי ', 'ראשלצ ']));
  assert.ok(S.listMatch('רונן רעננה', ['רונן אייס', 'רעננה']));
  assert.ok(!S.listMatch('רונן חיפה', ['רונן אייס', 'רעננה']));
});

test('hebrew normalization: double vav/yod, finals, geresh, Rishon', () => {
  assert.ok(S.listMatch('רונן איס', ['רונן אייס']));
  assert.ok(S.listMatch('פתח תקוה', ['פתח תקווה']));
  assert.ok(S.listMatch('ראשון לציון', ['ראשלצ']));
  assert.ok(S.listMatch('ראשל"צ', ['ראשון לציון']));
  assert.ok(S.listMatch('מנגל בית שמש', ['מנגל — מסעדה, בית שמש']));
  assert.ok(S.listMatch('ד\'קור', ['דקור הנגב']));
});

test('phones and numbers in any form', () => {
  assert.ok(S.listMatch('0523867000', ['x'], ['052-3867000']));
  assert.ok(S.listMatch('+972 52 386 7000', ['x'], ['052-3867000']));
  assert.ok(S.listMatch('1305', ['BSD-C-2612-1305']));
  assert.ok(!S.listMatch('---', ['anything']));
});

test('global search shows server location, linked cards, fuzzy and show-all', () => {
  const js = fs.readFileSync(new URL('../js/globalSearch.js', import.meta.url), 'utf8');
  assert.match(js, /p_limit: limit/);
  assert.match(js, /data-gs-moreall/);
  assert.match(js, /אולי התכוונת/);
  assert.match(js, /function linkedHtml/);
  assert.match(js, /r\.location/);
  const sql = fs.readFileSync(new URL('../supabase/migrations/20261210070000_global_search_v3.sql', import.meta.url), 'utf8');
  assert.match(sql, /security invoker/);
  assert.match(sql, /crm_search_tokens_match/);
  assert.match(sql, /crm_global_search_prev_20261210/);
});

test('every list screen uses the shared list search', () => {
  for (const f of ['businesses.html', 'leads.html', 'leads-hub.html', 'brokers.html', 'training-admin.html']) {
    const s = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(s, /BSDSearch\.listMatch/, f);
    assert.match(s, /js\/bsd-search\.js\?v=202612100900/, f);
  }
});
