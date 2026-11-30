import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const page = readFileSync(new URL('../smart-matches.html', import.meta.url), 'utf8');
const leadPage = readFileSync(new URL('../leads.html', import.meta.url), 'utf8');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function screen(side) {
  const actions = [];
  const context = {
    TARGET_TYPE: side, pendingMatches: new Set(), esc: escape,
    window: {location: {assign: url => actions.push(['navigate', url])}, BSDSmartPick: {scoreBucket: () => 'good'}},
    LEVEL_LABEL: {good: 'טובה'}, BUCKET_CLASS: {good: 'good'},
    BSDOrigin: {html: () => ''}, matchPairKey: (a,b) => a + ':' + b,
    saveView: () => actions.push(['save']), rememberResults: () => actions.push(['remember'])
  };
  runInNewContext(page.slice(page.indexOf('function cardHtml'), page.indexOf('function render(opts)')), context);
  return {context, actions};
}

const suggestion = {buyer_id: 'buyer/1', business_id: 'business/2', buyer: 'קונה לדוגמה', business: 'עסק לדוגמה', score: 70, how: [], why: [], caveats: []};

for (const [side, destination, id] of [['business', 'leads', 'buyer/1'], ['buyer', 'businesses', 'business/2']]) {
  test(`row and score open the matched record when selection is ${side}`, () => {
    const {context, actions} = screen(side);
    const html = context.cardHtml(suggestion, 3);
    const url = destination + '.html?open=' + encodeURIComponent(id) + '&from=smart-matches';
    assert.ok(html.includes('data-record-url="' + url + '"'));
    assert.ok(html.includes('<a href="' + url + '" onclick="event.stopPropagation()" class="sm-score'));
    assert.match(html, /role="link" tabindex="0"/);
    assert.match(html, /event\.key==='Enter'/);
    const row = {dataset: {recordUrl: url}};
    context.openMatchedRecord(row, {target: row});
    assert.deepEqual(actions, [['save'], ['remember'], ['navigate', url]]);
  });
}

test('nested controls do not open another record', () => {
  const {context, actions} = screen('business');
  const row = {dataset: {recordUrl: 'leads.html?open=buyer'}};
  for (const tag of ['a', 'button', 'input', 'select', 'textarea']) {
    context.openMatchedRecord(row, {target: {closest: selector => selector.includes(tag) ? {} : null}});
  }
  assert.equal(actions.length, 0);
});

test('the explanation expands independently without navigating', () => {
  const {context, actions} = screen('business');
  const html = context.cardHtml(suggestion, 3);
  assert.match(html, /<button[^>]+class="sm-toggle"[^>]+stopPropagation\(\);toggleCard\(this\)/);
  assert.ok(html.includes('aria-controls="sm-detail-3"'));
  assert.ok(html.includes('id="sm-detail-3"'));
  let open = false;
  const card = {classList: {toggle: () => {open = !open;}, contains: () => open}};
  const button = {closest: () => card, setAttribute: (name, value) => {button[name] = value;}};
  context.toggleCard(button);
  assert.equal(button['aria-expanded'], 'true');
  context.toggleCard(button);
  assert.equal(button['aria-expanded'], 'false');
  assert.equal(actions.length, 0);
});

test('native link activation also saves filters and scroll before leaving', () => {
  const block = page.slice(page.indexOf("document.getElementById('smList').addEventListener"), page.indexOf("window.addEventListener('popstate'"));
  const actions = [];
  let click;
  runInNewContext(block, {
    document: {getElementById: () => ({addEventListener: (type, listener, capture) => {assert.equal(type, 'click'); assert.equal(capture, true); click = listener;}})},
    saveView: () => actions.push('save'), rememberResults: () => actions.push('remember')
  });
  click({target: {closest: () => ({})}});
  assert.deepEqual(actions, ['save', 'remember']);
});

function historyFixture(response) {
  const list = {innerHTML: '', textContent: ''};
  let current = list;
  const calls = [];
  const query = {
    select() {return this;},
    eq(key, value) {calls.push([key, value]); return this;},
    order(key, opts) {calls.push([key, opts.ascending]); return response;}
  };
  const context = {
    document: {getElementById: () => current},
    window: {supabaseClient: {from: table => {assert.equal(table, 'record_notes'); return query;}}},
    esc: escape, userName: () => 'מטפל', creatorColor: () => '', fmtDateTime: value => value
  };
  runInNewContext(leadPage.slice(leadPage.indexOf('async function loadNotes('), leadPage.indexOf('async function addNote(')), context);
  return {context, list, calls, replace: () => {current = {innerHTML: ''};}};
}

test('full buyer card loads dated conversation notes for exactly that buyer and escapes text', async () => {
  const f = historyFixture({data: [{note_text: '<script>test</script>', author_id: 'staff', created_at: '2026/11/30'}]});
  await f.context.loadNotes('leads', 'buyer/1', 'leadNotesHistory');
  assert.deepEqual(f.calls, [['table_name', 'leads'], ['record_id', 'buyer/1'], ['created_at', false]]);
  assert.match(f.list.innerHTML, /&lt;script&gt;/);
  assert.match(f.list.innerHTML, /2026\/11\/30/);
  assert.ok(leadPage.includes("loadNotes('leads', lead.id, 'leadNotesHistory')"));
});

test('history errors and missing history have distinct messages', async () => {
  for (const response of [{error: {message: 'denied'}}, Promise.reject(new Error('offline'))]) {
    const f = historyFixture(response);
    await f.context.loadNotes('leads', 'buyer', 'leadNotesHistory');
    assert.match(f.list.textContent, /לא ניתן לטעון/);
    assert.equal(f.list.innerHTML, '');
  }
  const empty = historyFixture({data: []});
  await empty.context.loadNotes('leads', 'buyer', 'leadNotesHistory');
  assert.match(empty.list.innerHTML, /אין הערות עדיין/);
});

test('slow response cannot overwrite another buyer card', async () => {
  let finish;
  const f = historyFixture(new Promise(resolve => {finish = resolve;}));
  const loading = f.context.loadNotes('leads', 'buyer/1', 'leadNotesHistory');
  f.replace();
  finish({data: [{note_text: 'previous buyer', created_at: '', author_id: ''}]});
  await loading;
  assert.equal(f.list.innerHTML, '');
});
