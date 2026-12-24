import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../businesses.html', import.meta.url), 'utf8');
function fn(name) {
  const start = source.search(new RegExp('(?:async )?function ' + name + '\\('));
  assert.ok(start >= 0, name + ' missing');
  let i = source.indexOf('{', source.indexOf(')', start)), depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) break;
  }
  return source.slice(start, i + 1);
}
const base = {id:'b1',internal_name:'מינימרקט',business_number:'BSD-B-1001',owner_name:'ישראל ישראלי',owner_phone:'0541234567',city:'תל אביב',field:'מזון',asking_price:850000,status:'פעיל',agreement_status:'יש הסכם חתום',listing_status:'active',public_listing_active:true,anon_card_active:true,updated_at:'2026-12-02T05:00:00Z'};
function sandbox(saved = null, blocked = false) {
  const elements = {};
  const element = id => elements[id] ||= {value:id === 'fSearch' ? '' : id === 'fSort' ? 'updated_desc' : 'all',innerHTML:'',textContent:'',hidden:false,attributes:{},classList:{items:new Set(),toggle(name,force){const on = force ?? !this.items.has(name);if(on)this.items.add(name);else this.items.delete(name);return on;}},setAttribute(name,value){this.attributes[name]=value;}};
  const buttons = ['compact','detailed'].map(value=>({...element('layout-'+value),dataset:{businessLayout:value}}));
  const store = new Map(saved ? [['bsd:business-list-layout',saved]] : []);
  const c = {syncBizAgreementTabs(){},bsdListElsewhere(){},BSDLanguage:{label:(_,value)=>value},ALL_BIZ:[{...base}],ALL_USERS:[],BIZ_VIEW_MODE:'active',CURRENT_PROFILE:{role:'admin',id:'u1'},VIP_PUBLICATION_BY_BIZ:{},VIP_STATUS_KNOWN:false,PORTAL_ACCOUNT_BY_BIZ:{},PORTAL_STATUS_KNOWN:false,BROKER_NAME_BY_ID:{},window:{},notesTooltip:()=> 'הערות',notesIconStyle:()=>'',primarySummaryBadge:()=>'',extendedSummaryBadge:()=>'',userName:()=>'',creatorColor:()=>'',agreementBadge:()=>'',BSDAgreements:{light:status=>`<span class="agr-light">${status}</span>`},BSDOrigin:{html:()=>''},anonStatusBadge:()=>'',facebookRequestBadge:()=>'',filesIndicatorBadge:()=>'',distributionBadge:()=>'',document:{getElementById:element,querySelector:()=>null,querySelectorAll:()=>buttons},localStorage:{getItem(key){if(blocked)throw Error('blocked');return store.get(key);},setItem(key,value){if(blocked)throw Error('blocked');store.set(key,value);}}};
  c.renderArchiveTable=()=>c.syncBizArchiveChrome();
  vm.createContext(c);
  for(const name of ['esc','fmtMoney','fmtPhone','fmtDate','waPhoneDigits','waBtn','bizNumberBadge','listingStateStamp','isShownOnPublicSite','isPortalConnected','bizFlag','businessFlagsRow','businessIdentityCell','canSendAgreement','canManageBiz','readBusinessListLayout','applyBusinessListLayout','setBusinessListLayout','toggleBusinessExtraFilters','businessRowMenu','compactBusinessAgreement','compactBusinessContacts','compactBusinessRow','syncBizArchiveChrome','renderTable'])vm.runInContext(fn(name),c);
  vm.runInContext('var BUSINESS_LIST_LAYOUT=readBusinessListLayout();',c);
  return {c,element,buttons,store};
}

test('compact mode displays full escaped long business names and only relevant list records',()=>{
  const {c,element}=sandbox();
  const name='חברה משפחתית ותיקה למכירת ציוד מקצועי ושירותי תחזוקה לעסקים ולמוסדות בכל הארץ <script>alert(1)</script>';
  c.ALL_BIZ=[{...base,internal_name:name},{...base,id:'lead',crm_stage:'lead'}];
  c.renderTable();
  assert.match(element('bizBody').innerHTML,/biz-strip-name/);
  assert.ok(element('bizBody').innerHTML.includes(c.esc(name)));
  assert.ok(!element('bizBody').innerHTML.includes('<script>'));
  assert.equal(element('bizListCount').textContent,'1 עסקים');
  assert.match(source,/\.biz-strip-name\{[^}]*white-space:normal;overflow:visible;overflow-wrap:anywhere/);
});

test('both layouts share filtering, sorting and empty results',()=>{
  const {c,element}=sandbox();
  c.ALL_BIZ=[{...base,created_at:'2026-12-24'},{...base,created_at:'2026-12-23',id:'b2',internal_name:'מסעדה',business_number:'BSD-B-1002',asking_price:500000,agreement_status:'נשלח הסכם לחתימה'}];
  element('fSearch').value='1002';c.renderTable();
  assert.match(element('bizBody').innerHTML,/מסעדה/);assert.ok(!element('bizBody').innerHTML.includes('מינימרקט'));
  c.setBusinessListLayout('detailed');assert.match(element('bizBody').innerHTML,/מסעדה/);assert.ok(!element('bizBody').innerHTML.includes('biz-strip-name'));
  c.setBusinessListLayout('compact');element('fSearch').value='';element('fAgreement').value='נשלח הסכם לחתימה';c.renderTable();assert.equal(element('bizListCount').textContent,'1 עסקים');
  element('fAgreement').value='all';element('fSort').value='price_desc';c.renderTable();assert.ok(element('bizBody').innerHTML.indexOf('מינימרקט')<element('bizBody').innerHTML.indexOf('מסעדה'));
  element('fSearch').value='אין תוצאה כזו';c.renderTable();assert.match(element('bizBody').innerHTML,/לא נמצאו עסקים/);assert.equal(element('bizListCount').textContent,'0 עסקים');
});

test('layout choice is saved, restored and usable when browser storage is blocked',()=>{
  const {c,element,buttons,store}=sandbox();c.renderTable();assert.ok(element('bizTableWrap').classList.items.has('is-compact'));
  c.setBusinessListLayout('detailed');assert.equal(store.get('bsd:business-list-layout'),'detailed');assert.equal(buttons[1].attributes['aria-pressed'],'true');
  const restored=sandbox('detailed');restored.c.renderTable();assert.ok(!restored.element('bizTableWrap').classList.items.has('is-compact'));
  const unavailable=sandbox(null,true);assert.doesNotThrow(()=>unavailable.c.renderTable());assert.doesNotThrow(()=>unavailable.c.setBusinessListLayout('detailed'));
});

test('compact list preserves agreement states and does not reveal manager flags to agents',()=>{
  const {c}=sandbox();assert.match(c.compactBusinessAgreement(base),/הסכם חתום/);assert.match(c.compactBusinessAgreement({...base,agreement_status:'נשלח הסכם לחתימה'}),/הסכם נשלח לחתימה/);assert.match(c.compactBusinessAgreement({...base,agreement_status:null}),/אין הסכם/);
  assert.match(c.compactBusinessRow(base,'row-signed'),/data-flag="portal"/);c.CURRENT_PROFILE={role:'agent',id:'agent'};
  const html=c.compactBusinessRow(base,'row-signed');assert.ok(!html.includes('data-flag="portal"'));assert.ok(!html.includes('data-flag="vip"'));assert.ok(!html.includes('שליחת הסכם'));
  assert.match(c.compactBusinessRow({...base,listing_status:'sold'},'row-sold'),/נמכר/);assert.match(c.compactBusinessRow({...base,listing_status:'removed'},'row-removed'),/לא פעיל/);
});

test('contact actions use the actual owner phone and omit invalid or missing numbers',()=>{
  const {c}=sandbox();const html=c.compactBusinessContacts(base);assert.match(html,/href="tel:0541234567"/);assert.match(html,/href="https:\/\/wa.me\/972541234567"/);
  assert.equal(c.compactBusinessContacts({...base,owner_phone:''}),'');assert.equal(c.compactBusinessContacts({...base,owner_phone:'javascript:alert(1)'}),'');
});

test('extra filters remain accessible and archive hides active list controls',()=>{
  const {c,element}=sandbox();c.toggleBusinessExtraFilters();assert.equal(element('bizMoreFilters').attributes['aria-expanded'],'true');c.toggleBusinessExtraFilters();assert.equal(element('bizMoreFilters').attributes['aria-expanded'],'false');
  c.BIZ_VIEW_MODE='archive';c.renderTable();assert.equal(element('bizTableWrap').hidden,true);assert.equal(element('bizListControls').hidden,true);
  c.BIZ_VIEW_MODE='active';c.renderTable();assert.equal(element('bizTableWrap').hidden,false);assert.equal(element('bizListControls').hidden,false);
});

test('compact agreement uses one status button and routes PDF and send actions by availability',()=>{
  const {c}=sandbox();
  const record={...base,agreement_pdf_path:'agreements/businesses/b1.pdf'};
  const signed=c.compactBusinessRow(record,'row-signed');
  assert.match(signed,/biz-strip-agreement-button agr-signed[^>]+aria-controls="biz-agreement-b1"/);
  assert.match(signed,/BSDSignedView.open\('businesses','b1',this\)/);
  assert.match(c.compactBusinessAgreement({...base,agreement_pdf_path:null}),/צפייה בהסכם החתום/);
  assert.match(signed,/downloadAgreementPdf\('businesses','b1'\)/);
  assert.equal(signed.match(/sendAgreementForBiz\('b1'\)/g)?.length,1);

  const sent=c.compactBusinessRow({...base,agreement_status:'נשלח הסכם לחתימה'},'row-sent');
  assert.match(sent,/biz-strip-agreement-button agr-sent/);
  assert.match(sent,/הסכם נשלח לחתימה/);
  assert.equal(sent.match(/sendAgreementForBiz\('b1'\)/g)?.length,1);

  const empty=c.compactBusinessAgreement({...base,agreement_status:null});
  assert.match(empty,/biz-strip-agreement-button agr-none/);
  assert.match(empty,/disabled>צפייה בהסכם/);
  assert.match(empty,/disabled>הורדת הסכם/);
  assert.match(empty,/אין קובץ הסכם שמור/);

  c.CURRENT_PROFILE={role:'agent',id:'agent'};
  assert.doesNotMatch(c.compactBusinessAgreement(record),/sendAgreementForBiz/);
  assert.match(c.compactBusinessAgreement(record),/viewAgreementPdf/);
});
