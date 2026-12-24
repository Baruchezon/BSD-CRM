import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../businesses.html', import.meta.url), 'utf8');
const section = (start, end) => {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from);
  assert.ok(from >= 0 && to > from);
  return html.slice(from, to);
};

function setup({ websiteResponse = {}, publishFailsOnce = false } = {}){
  const business = {
    id: 'business', listing_status: 'active', crm_stage: null, is_archived: false,
    distribution_status: 'not_distributed', public_listing_active: false, anon_card_active: false
  };
  const dbGrants = new Map();
  const state = { original: new Map(), draft: new Map() };
  const form = { dataset: { bizId: business.id, distributionEdited: 'true' }, querySelector: () => ({}) };
  const fields = {
    internal_name: { value: 'Internal name' }, listing_status: { value: 'active' },
    anon_display_name: { value: 'Anonymous title' }, anon_summary: { value: 'Anonymous summary' },
    anon_card_active: { checked: false, dataset: {} },
    bizAllAgents: { checked: true }, bizSelective: { checked: true },
    bizGrantUser: { value: 'agent' }, bizGrantLevel: { value: 'full' },
    bizAccessGrantsList: { distributionGrants: state },
    public_listing_active: { checked: true, dataset: { edited: 'true' } },
    bsdSitePublishTitle: { value: 'Public title' }, bsdSitePublishText: { value: 'Public description' },
    bizDistributionSaveStatus: { textContent: '' },
  };
  const messages = [];
  let publishCalls = 0;
  let closed = false;
  const database = {
    from(table){
      return {
        select: () => ({ eq: () => ({ single: async () => ({ data: { ...business } }) }) }),
        update(patch){
          assert.equal(table, 'businesses');
          assert.notEqual(patch.public_listing_active, true);
          return { eq: () => ({ select: () => ({ single: async () => {
            Object.assign(business, patch);
            return { data: { ...business } };
          } }) }) };
        },
        insert(grant){
          assert.equal(table, 'business_access_grants');
          assert.ok(!dbGrants.has(grant.granted_to));
          dbGrants.set(grant.granted_to, grant.access_level);
          return { select: () => ({ single: async () => ({ data: { id: 'grant' } }) }) };
        },
      };
    },
  };
  const context = vm.createContext({
    document: { getElementById: id => fields[id] },
    window: { supabaseClient: database, bsdSaveFlash: (kind, title, detail) => messages.push([kind, title, detail]) },
    ALL_BIZ: [{ ...business }], ARCHIVED_BIZ: [], BIZ_FORM_BASELINE: null,
    BIZ_GUARDED_TEXT_FIELDS: [], BIZ_EXIT_AFTER_SAVE: null, AI_EDIT_PENDING: {}, AI_EDIT_REVERTED: {},
    CURRENT_PROFILE: { id: 'admin' }, BSDExposure: { read: () => ({}) },
    bsdGuardPersonSave: async () => ({ proceed: true, override: null }), bsdLeadOpenDupCard(){}, bsdWarnCardDuplicates(){}, bsdDupCardUrl: m => m.id, bsdSetButtonLoading(){}, bsdLogActivity(){}, bsdBizResetDirty(){}, bsdActivateBizTab(){},
    bsdQueueAnonPdfSync(){}, queuePortalDistributionNotice(){}, sendBusinessDistributionNotices(){},
    normalizeWebsite: value => value, bsdAnonIdentifierLeaks: () => [], bsdAnonRuleScan: () => [],
    closeModal(){ closed = true; }, async loadBusinesses(){},
    renderBizAccessGrants(){ fields.bizGrantUser.value = ''; fields.bizGrantLevel.value = ''; },
    async bsdPublishBusinessContent(id, publication){
      assert.equal(id, business.id);
      assert.equal(publication.action, 'activate');
      assert.deepEqual(Object.keys(publication), ['action']);
      assert.equal(business.anon_summary, 'Anonymous summary');
      if (++publishCalls === 1 && publishFailsOnce) throw new Error('Temporary publication failure');
      business.public_listing_active = true;
      return { refresh: 'workflow_queued', anon_card_active: true, ...websiteResponse };
    },
  });
  vm.runInContext([
    section('function distributionDeliveryText(health){', 'async function loadBizChannelChecks'),
    section('function stageBizGrant()', 'async function toggleBizAccessAudit('),
    section('async function saveBiz(e)', 'async function sendAgreementForBiz('),
  ].join('\n'), context);
  return { save: () => context.saveBiz({ target: form, preventDefault(){} }),
    business, dbGrants, messages, fields, closed: () => closed };
}

test('saving the card keeps anonymous distribution, public listing and a selected full grant together', async () => {
  const page = setup();
  await page.save();
  assert.equal(page.business.distribution_status, 'all_authorized');
  assert.equal(page.business.anon_card_active, true);
  assert.equal(page.business.public_listing_active, true);
  assert.equal(page.dbGrants.get('agent'), 'full');
  assert.equal(page.closed(), true);
});

test('saving public distribution works without an image or image approval', async () => {
  const page = setup();
  await page.save();
  assert.equal(page.business.public_listing_active, true);
  assert.equal(page.dbGrants.get('agent'), 'full');
  assert.equal(page.closed(), true);
  assert.match(page.messages.at(-1)[2], /עדכון האתר נכנס לביצוע/);
});

test('missing cover and generic copy are explained after a successful public save', async () => {
  const page = setup({ websiteResponse: { photo_unavailable: true, generic_copy: true } });
  await page.save();
  assert.equal(page.business.public_listing_active, true);
  assert.equal(page.closed(), true);
  assert.match(page.messages.at(-1)[2], /מלל כללי/);
  assert.match(page.messages.at(-1)[2], /הפרסום ימשיך בלעדיה/);
});

test('retrying a failed publication keeps the saved full grant and completes the public listing', async () => {
  const page = setup({ publishFailsOnce: true });
  await page.save();
  assert.equal(page.business.public_listing_active, false);
  assert.equal(page.dbGrants.get('agent'), 'full');
  assert.equal(page.closed(), false);
  assert.equal(page.messages.at(-1)[0], 'warn');
  await page.save();
  assert.equal(page.business.public_listing_active, true);
  assert.equal(page.dbGrants.size, 1);
  assert.equal(page.closed(), true);
});

test('uploads up to four photos, keeps successful files after an upload error and saves cover order', async () => {
  const id = '12345678-1234-1234-1234-123456789012';
  const status = { dataset: {}, isConnected: true };
  const approvals = { checked: false };
  const row = { id, updated_at: '2026-11-30T06:40:00Z', public_listing_photo_paths: null };
  let uploads = 0;
  let counter = 0;
  const context = vm.createContext({
    document: { getElementById: key => ({ bsdPublicPhotoStatus: status, bsdPublicPhotoApproved: approvals })[key] },
    crypto: { randomUUID: () => '87654321-4321-4321-4321-' + String(++counter).padStart(12, '0') },
    bsdFindCachedBiz: () => null,
    window: { supabaseClient: {
      from() {
        const query = {
          eq: () => query, select: () => query,
          single: async () => ({ data: { ...row } }),
          maybeSingle: async () => ({ data: { ...row } }),
          update: patch => { Object.assign(row, patch); return query; }
        };
        return query;
      },
      storage: { from: () => ({ upload: async (path, file, options) => {
        uploads++;
        assert.equal(options.contentType, 'image/jpeg');
        return { error: file.name === 'failed.jpg' ? { message: 'test upload rejected' } : null };
      } }) }
    } }
  });
  vm.runInContext(readFileSync(new URL('../js/business-public-photos.js', import.meta.url), 'utf8') +
    '\nbsdRenderPublicPhotos = () => {};', context);
  const files = ['failed.jpg', '1.jpg', '2.jpg', '3.jpg', '4.jpg', '5.jpg'].map(name => ({ name, type: '', size: 32 }));
  const input = { files, value: 'selected' };
  assert.equal(await context.bsdUploadPublicSiteImage(id, input), false);
  assert.equal(input.value, 'selected');
  assert.equal(uploads, 0);
  approvals.checked = true;
  assert.equal(await context.bsdUploadPublicSiteImage(id, input), true);
  assert.equal(uploads, 5);
  assert.equal(row.public_listing_photo_paths.length, 4);
  assert.match(status.textContent, /failed.jpg לא עלה/);
  const last = row.public_listing_photo_paths[3];
  assert.equal(await context.bsdUpdatePublicPhotos(id, { primary: last }), true);
  assert.equal(row.public_listing_photo_paths[0], last);
  assert.equal(await context.bsdUpdatePublicPhotos(id, { remove: last }), true);
  assert.equal(row.public_listing_photo_paths.length, 3);
});

test('three Facebook photos have exactly one visible website choice that survives switching and reopening', async () => {
  class Element {
    constructor(){ this.children = []; this.attributes = {}; }
    append(...children){ this.children.push(...children); }
    replaceChildren(...children){ this.children = children; }
    setAttribute(name, value){ this.attributes[name] = value; }
  }
  const id = '12345678-1234-1234-1234-123456789012';
  const paths = [1, 2, 3].map(n => `public-listings/${id}/87654321-4321-4321-4321-${String(n).padStart(12, '0')}.jpg`);
  const row = { id, updated_at: '2026-11-30T13:00:00Z', public_listing_photo_paths: paths };
  const gallery = new Element();
  const status = { dataset: {}, isConnected: true };
  const empty = {};
  const context = vm.createContext({
    Image: Element,
    document: {
      createElement: () => new Element(),
      getElementById: key => ({ bsdPublicPhotoGallery: gallery, bsdPublicPhotoStatus: status, bsdPublicPhotoEmpty: empty })[key],
    },
    bsdFindCachedBiz: () => null,
    window: { supabaseClient: {
      from(){
        let patch;
        const query = {
          eq: () => query, select: () => query,
          update: value => { patch = value; return query; },
          single: async () => ({ data: { ...row } }),
          maybeSingle: async () => { Object.assign(row, patch); return { data: { ...row } }; },
        };
        return query;
      },
      storage: { from: () => ({ getPublicUrl: path => ({ data: { publicUrl: 'https://example.test/' + path } }) }) },
    } },
  });
  vm.runInContext(readFileSync(new URL('../js/business-public-photos.js', import.meta.url), 'utf8'), context);
  const chosen = () => gallery.children.filter(card => card.children[0].attributes['aria-pressed'] === 'true');
  const verify = expected => {
    assert.equal(gallery.children.length, row.public_listing_photo_paths.length);
    assert.equal(chosen().length, 1);
    assert.match(chosen()[0].className, /is-selected/);
    assert.equal(chosen()[0].children[0].children[1].textContent, '✓ נבחר לאתר');
    assert.equal(chosen()[0].children[0].children[0].src, 'https://example.test/' + expected);
    for (const card of gallery.children.filter(card => !chosen().includes(card))) {
      assert.equal(card.children[0].children[1].textContent, 'בחר לאתר');
      assert.equal(card.children[1].textContent, 'לפייסבוק');
      assert.ok(!card.className.includes('is-selected'));
    }
  };
  context.bsdRenderPublicPhotos(row);
  verify(paths[0]);
  await gallery.children[1].children[0].onclick();
  verify(paths[1]);
  assert.deepEqual(new Set(row.public_listing_photo_paths), new Set(paths));
  assert.match(status.textContent, /הבחירה נשמרה/);
  context.bsdRenderPublicPhotos({ ...row });
  verify(paths[1]);
  await gallery.children[2].children[0].onclick();
  verify(paths[2]);
  await chosen()[0].children[3].onclick();
  verify(paths[1]);
  assert.equal(await context.bsdUpdatePublicPhotos(id, { primary: paths[2] }), false);
  verify(paths[1]);
});
