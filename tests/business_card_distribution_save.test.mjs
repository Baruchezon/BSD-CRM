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

function setup({ approved = true, imagePath = 'approved-photo.png', publishFailsOnce = false } = {}){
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
    bsdPublicPhotoApproved: { checked: approved },
    bsdSitePublishTitle: { value: 'Public title' }, bsdSitePublishText: { value: 'Public description' },
    bsdPublicPhotoPreview: { dataset: { imagePath }, complete: true, naturalWidth: 1200 },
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
    CURRENT_PROFILE: { id: 'admin' },
    bsdSetButtonLoading(){}, bsdLogActivity(){}, bsdBizResetDirty(){}, bsdActivateBizTab(){},
    bsdQueueAnonPdfSync(){}, queuePortalDistributionNotice(){}, sendBusinessDistributionNotices(){},
    normalizeWebsite: value => value, bsdAnonIdentifierLeaks: () => [], bsdAnonRuleScan: () => [],
    closeModal(){ closed = true; }, async loadBusinesses(){},
    renderBizAccessGrants(){ fields.bizGrantUser.value = ''; fields.bizGrantLevel.value = ''; },
    async bsdPublishBusinessContent(id, publication){
      assert.equal(id, business.id);
      assert.equal(publication.action, 'activate');
      assert.equal(publication.expected_image_path, approved && imagePath ? imagePath : undefined);
      assert.equal(publication.accepted_image_anonymity, approved && imagePath ? true : undefined);
      assert.equal(business.anon_summary, 'Anonymous summary');
      if (++publishCalls === 1 && publishFailsOnce) throw new Error('Temporary publication failure');
      business.public_listing_active = true;
      return { refresh: 'workflow_queued' };
    },
  });
  vm.runInContext([
    section('function stageBizGrant()', 'async function toggleBizAccessAudit('),
    section('function readBizWebsiteActivation()', 'async function bsdPublishToWebsite('),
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
  const page = setup({ approved: false, imagePath: '' });
  await page.save();
  assert.equal(page.business.public_listing_active, true);
  assert.equal(page.dbGrants.get('agent'), 'full');
  assert.equal(page.closed(), true);
  assert.match(page.messages.at(-1)[2], /עדכון האתר נכנס לביצוע/);
});

test('an unapproved draft image is skipped without blocking public distribution', async () => {
  const page = setup({ approved: false });
  await page.save();
  assert.equal(page.business.public_listing_active, true);
  assert.equal(page.closed(), true);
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
