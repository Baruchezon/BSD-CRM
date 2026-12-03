import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

async function inlineScripts(file) {
  const html = await readFile(new URL(`../../${file}`, import.meta.url), 'utf8');
  return [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1])
    .filter(source => source.trim());
}

test('VIP admin and leads hub inline scripts parse', async () => {
  for (const file of ['vip-admin.html', 'leads-hub.html', 'vip-test.html']) {
    for (const source of await inlineScripts(file)) assert.doesNotThrow(() => new Function(source), file);
  }
});

test('VIP publications use anonymous files and include business images', async () => {
  const api = await readFile(new URL('../../supabase/functions/vip-api/index.ts', import.meta.url), 'utf8');
  const saleFiles = await readFile(new URL('../../js/saleFileModule2.js', import.meta.url), 'utf8');
  const portal = await readFile(new URL('../../vip-test.html', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../../migrations/2026-09-17_vip_anonymous_files.sql', import.meta.url), 'utf8');
  assert.match(api, /document_type.*anonymous_summary/s);
  assert.match(api, /business_file_meta/);
  assert.match(api, /imagesByBusiness/);
  assert.match(saleFiles, /documentType === 'anonymous_summary' \? 1 : 2/);
  assert.match(portal, /bizimages/);
  assert.match(migration, /document_type = 'anonymous_summary'/);
  assert.match(migration, /confidentiality_level = 1/);
});

test('business list shows the current VIP publication status', async () => {
  const businesses = await readFile(new URL('../../businesses.html', import.meta.url), 'utf8');
  const integration = await readFile(new URL('../../js/vip-crm-integration.js', import.meta.url), 'utf8');
  const api = await readFile(new URL('../../supabase/functions/vip-api/index.ts', import.meta.url), 'utf8');
  assert.match(businesses, /מופץ ללקוחות VIP/);
  assert.match(businesses, /לא מופץ ללקוחות VIP/);
  assert.match(businesses, /vipPublicationBadge\(b\)/);
  assert.match(integration, /bsd:vip-publication-changed/);
  assert.match(api, /admin_business_publications/);
});

test('business and buyer identity columns use fixed aligned slots', async () => {
  const businesses = await readFile(new URL('../../businesses.html', import.meta.url), 'utf8');
  const leads = await readFile(new URL('../../leads.html', import.meta.url), 'utf8');
  // Business rows still use the fixed identity grid (menu column, title, number, status).
  assert.match(businesses, /class="record-identity"/);
  assert.match(businesses, /class="record-title-line"/);
  assert.match(businesses, /class="record-number-slot"/);
  assert.match(businesses, /record-status-grid/);
  assert.match(businesses, /businessIdentityCell/);
  // Buyers list identity was replaced by compact strips (2ddc829, 2026-12-02).
  // The strip rows are the aligned slots: name and client number on one flex row,
  // then meta and actions. leadIdentityCell remains for the name/number contract.
  assert.match(leads, /class="buyer-strip-heading"/);
  assert.match(leads, /class="buyer-strip-name"/);
  assert.match(leads, /class="buyer-strip-heading">[\s\S]{0,400}\$\{clientNumberBadge\(l\)\}/);
  assert.match(leads, /class="buyer-strip-meta"/);
  assert.match(leads, /class="buyer-strip-bottom"/);
  assert.match(leads, /class="buyer-strip-actions"/);
  assert.match(leads, /\.buyer-strip-heading,\.buyer-strip-meta,\.buyer-strip-bottom,\.buyer-strip-actions\{display:flex;align-items:center/);
  assert.match(leads, /leadIdentityCell/);
});

test('business rows remain clickable after the identity layout change', async () => {
  const businesses = await readFile(new URL('../../businesses.html', import.meta.url), 'utf8');
  assert.match(businesses, /<tr class="\$\{rowCls\}"[^>]+onclick="openBizForm\('\$\{b\.id\}'\)"/);
  assert.match(businesses, /class="record-info"[^>]+onclick="event\.stopPropagation\(\);openBizForm\('\$\{b\.id\}'\)"/);
  assert.doesNotMatch(businesses, /class="phone-cell"[^>]+onclick="event\.stopPropagation\(\)"/);
  assert.match(businesses, /href="tel:\$\{esc\(b\.owner_phone\)\}" onclick="event\.stopPropagation\(\)"/);
});

test('VIP admin return link preserves the originating record', async () => {
  const integration = await readFile(new URL('../../js/vip-crm-integration.js', import.meta.url), 'utf8');
  const admin = await readFile(new URL('../../vip-admin.html', import.meta.url), 'utf8');
  assert.match(integration, /businesses\.html\?open=/);
  assert.match(integration, /leads\.html\?open=/);
  assert.match(admin, /vipBackLink/);
  assert.doesNotMatch(admin, /href="leads\.html">חזרה לקונים/);
});

test('VIP inquiry inbox is not a leads-hub tab', async () => {
  const hub = await readFile(new URL('../../leads-hub.html', import.meta.url), 'utf8');
  const admin = await readFile(new URL('../../vip-admin.html', import.meta.url), 'utf8');
  const api = await readFile(new URL('../../supabase/functions/vip-api/index.ts', import.meta.url), 'utf8');
  const portal = await readFile(new URL('../../vip-test.html', import.meta.url), 'utf8');
  assert.doesNotMatch(hub, /לידים לקוחות VIP/);
  assert.doesNotMatch(hub, /data-tab="vip"/);
  assert.doesNotMatch(hub, /admin_inquiries|admin_inquiry_action|renderVipLeads|openVipInquiry|countVip/);
  assert.doesNotMatch(admin, /leads-hub\.html\?tab=vip/);
  assert.doesNotMatch(admin, /פתח לידי VIP/);
  // Buyer portal, inquiry submission, and VIP publishing stay in place.
  assert.match(portal, /inquiry/);
  assert.match(api, /async function handleInquiry/);
  assert.match(api, /admin_publish_business|admin_business_publications/);
  assert.match(api, /handleAdminInquiries/);
});

test('VIP favorites are personal bookmarks and do not create workflow records', async () => {
  const api = await readFile(new URL('../../supabase/functions/vip-api/index.ts', import.meta.url), 'utf8');
  const portal = await readFile(new URL('../../vip-test.html', import.meta.url), 'utf8');
  const start = api.indexOf('async function handleInterest');
  const end = api.indexOf('async function handleInquiry', start);
  const handler = api.slice(start, end);
  assert.match(handler, /vip_interests/);
  assert.doesNotMatch(handler, /from\("matches"\)|from\("tasks"\)/);
  assert.match(portal, /המועדפים שלי/);
  assert.match(portal, /שמור במועדפים/);
  assert.match(portal, /נשמר במועדפים/);
});
