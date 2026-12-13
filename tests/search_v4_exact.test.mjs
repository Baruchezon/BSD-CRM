// 13.12.2026: exact phrase search ("..."), highlight, matched_in, and the "found elsewhere" hint on empty lists.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
await import('../js/bsd-search.js');
const S = globalThis.BSDSearch;

test('quoted phrase must appear contiguous and in order; plain words any order', () => {
  assert.equal(S.textMatch('"איזון תעשיות"', ['איזון תעשיות בע"מ']), true);
  assert.equal(S.textMatch('"תעשיות איזון"', ['איזון תעשיות']), false);
  assert.equal(S.textMatch('תעשיות איזון', ['איזון תעשיות']), true);
  assert.equal(S.textMatch('"אחים איזון"', ['איזון', 'אחים']), false);
  assert.equal(S.textMatch('"ראשון לציון" פיצה', ['פיצה בראשון לציון']), true);
  assert.equal(S.textMatch('בע״מ דנכר', ['דנכר מערכות בע״מ']), true); // ״ alone is not a quote
  assert.equal(S.textMatch('"', ['x']), false);
});

test('highlight marks normalized matches and escapes html', () => {
  assert.equal(S.highlight('ברוך איזון', 'אִיזוּן'), 'ברוך <mark class="bsd-hl">איזון</mark>');
  assert.equal(S.highlight('<b>x</b>', 'zz'), '&lt;b&gt;x&lt;/b&gt;');
});

test('global search shows matched_in, highlight, and empty lists ask where else it exists', () => {
  const js = fs.readFileSync(new URL('../js/globalSearch.js', import.meta.url), 'utf8');
  assert.match(js, /r\.matched_in/);
  assert.match(js, /BSDSearch\.highlight/);
  assert.match(js, /function elsewhere/);
  for (const f of ['businesses.html', 'leads.html', 'leads-hub.html']) {
    const s = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(s, /bsdListElsewhere\(body,/, f);
  }
  const sql = fs.readFileSync(new URL('../supabase/migrations/20261213100000_global_search_v4_exact.sql', import.meta.url), 'utf8');
  assert.match(sql, /crm_search_phrases/);
  assert.match(sql, /matched_in text/);
  assert.match(sql, /crm_global_search_prev_20261213/);
});
