// Buyers list VIP badge: registered alert subscribers and active VIP accounts
// are matched in batch by id, then normalized email/phone. Tests stay out.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const source = read('js/buyer-vip-badge.js');
const leads = read('leads.html');

function api() {
  const ctx = { window: {}, globalThis: {} };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  return ctx.BSDBuyerVipBadge || ctx.window.BSDBuyerVipBadge;
}

const buyers = [
  { id: 'b-link', email: 'linked@example.com', phone: '050-1111111' },
  { id: 'b-mail', email: 'Mail.User@Example.com', phone: '0520000000' },
  { id: 'b-phone', email: 'other@example.com', phone: '053-2222222', phone2: '0543333333' },
  { id: 'b-plain', email: 'plain@example.com', phone: '0509999999' },
  { id: 'b-account', email: 'acct@example.com', phone: '0584444444' }
];

test('direct subscriber links mark the matching buyer card', () => {
  const badge = api();
  const ids = badge.vipBuyerIdSet(buyers, [
    { id: 's1', status: 'active', crm_lead_id: 'b-link', email: 'x@example.com', phone: '0500000000' },
    { id: 's2', status: 'active', buyer_id: 'b-plain', email: 'plain@example.com' }
  ], []);
  assert.equal(ids.has('b-link'), true);
  assert.equal(ids.has('b-plain'), true);
  assert.equal(ids.has('b-mail'), false);
});

test('normalized email and last-9 phone digits match unlinked subscribers', () => {
  const badge = api();
  const ids = badge.vipBuyerIdSet(buyers, [
    { id: 's-mail', status: 'active', email: 'mail.user@example.com', phone: '' },
    { id: 's-phone', status: 'active', email: '', phone: '+972-54-333-3333' }
  ], []);
  assert.equal(ids.has('b-mail'), true);
  assert.equal(ids.has('b-phone'), true);
  assert.equal(ids.has('b-plain'), false);
});

test('inactive, archived, and test subscribers never mark a buyer', () => {
  const badge = api();
  const ids = badge.vipBuyerIdSet(buyers, [
    { id: 't1', status: 'active', is_test: true, crm_lead_id: 'b-link', email: 'linked@example.com' },
    { id: 't2', status: 'unsubscribed_all', crm_lead_id: 'b-mail', email: 'mail.user@example.com' },
    { id: 't3', status: 'active', archived_at: '2026-12-01', buyer_id: 'b-phone', phone: '0532222222' }
  ], []);
  assert.equal(ids.size, 0);
});

test('active VIP login accounts mark their buyer; blocked accounts do not', () => {
  const badge = api();
  const ids = badge.vipBuyerIdSet(buyers, [], [
    { buyer_id: 'b-account', status: 'active' },
    { buyer_id: 'b-plain', status: 'blocked' },
    { buyer_id: 'b-link', status: 'deleted', deleted_at: '2026-01-01' }
  ]);
  assert.deepEqual([...ids], ['b-account']);
});

test('roster and list rows merge so is_test and crm_lead_id are both available', () => {
  const badge = api();
  const merged = badge.mergeSubscriberSources(
    [{ id: 's1', status: 'active', is_test: false, email: 'linked@example.com', phone: '0501111111' }],
    [{ id: 's1', status: 'active', crm_lead_id: 'b-link', email: 'linked@example.com' },
     { id: 's-test', status: 'active', is_test: true, crm_lead_id: 'b-plain' }]
  );
  const ids = badge.vipBuyerIdSet(buyers, merged, []);
  assert.equal(ids.has('b-link'), true);
  assert.equal(ids.has('b-plain'), false);
});

test('buyers list renders a left-side VIP badge and loads flags in one batch', () => {
  assert.match(leads, /js\/buyer-vip-badge\.js/);
  assert.match(leads, /function loadBuyerVipFlags\(/);
  assert.match(leads, /BSDBuyerVipBadge\.vipBuyerIdSet/);
  assert.match(leads, /buyer-vip-badge/);
  assert.match(leads, /לקוח VIP רשום במערכת לקבלת עסקים/);
  assert.match(leads, /\$\{buyerVipBadge\(l\)\}/);
  assert.match(leads, /row-vip/);
  assert.match(leads, /loadBuyerVipFlags\(\)/);
  assert.match(leads, /businessAlertAdmin\('roster'\)/);
  assert.match(leads, /businessAlertAdmin\('list'\)/);
  assert.match(leads, /action: 'admin_list'/);
  assert.doesNotMatch(leads, /business_alert_subscribers'\)\.select/);
  const heading = leads.match(/class="buyer-strip-heading">[\s\S]{0,500}/)[0];
  assert.match(heading, /\$\{clientNumberBadge\(l\)\}/);
  assert.match(heading, /\$\{buyerVipBadge\(l\)\}/);
});

test('badge helper exposes the Hebrew tooltip used on the row', () => {
  const badge = api();
  assert.equal(badge.TOOLTIP, 'לקוח VIP רשום במערכת לקבלת עסקים');
  assert.match(badge.badgeHtml(true), /buyer-vip-badge/);
  assert.equal(badge.badgeHtml(false), '');
});
