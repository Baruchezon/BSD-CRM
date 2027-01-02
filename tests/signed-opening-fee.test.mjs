import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feeBreakdown, resolveSellerOpeningFee } from '../supabase/functions/complete-signed-agreement/opening-fee.mjs';
const now = Date.parse('2027-01-02T12:00:00Z');
const base = {
  code:'sample', record_table:'businesses', record_id:'record', kind:'agreement',
  created_by:'operator', created_at:'2027-01-01T12:00:00Z', expires_at:'2027-01-04T12:00:00Z', revoked_at:null,
  target_url:'https://baruchezon.github.io/bsd-contracts/bsd-contract-signing-seller.html?pf=sample-token&oneTimePayment=3000'
};
const resolve = (links=[base], displayedFee='3000', extras={}) => resolveSellerOpeningFee({links,displayedFee,prefillToken:'sample-token',table:'businesses',recordId:'record',now,...extras});
test('3000 net is 3540 gross',()=>assert.deepEqual(feeBreakdown('3000'),{net_agorot:300000,vat_agorot:54000,amount_agorot:354000}));
test('4000 net is 4720 gross',()=>assert.equal(feeBreakdown('4000').amount_agorot,472000));
test('other fees round to nearest agora',()=>assert.equal(feeBreakdown('1234.56').amount_agorot,145678));
test('reject invalid or unbounded input',()=>{for(const v of ['-1','4,000','NaN','1e4','200001','3.001','',4000]) assert.equal(feeBreakdown(v),null);});
test('confirmed fee from matching issued link',()=>assert.deepEqual(resolve(),{status:'calculated',source_code:'sample',net_agorot:300000,vat_agorot:54000,amount_agorot:354000}));
test('zero fee does not request payment',()=>assert.equal(resolve([{...base,target_url:base.target_url.replace('3000','0')}],'0').status,'no_charge'));
test('wrong displayed amount, missing or duplicate links, custom terms, expired and foreign links are held',()=>{
  for(const out of [resolve([base],'4000'),resolve([]),resolve([base,{...base,code:'another'}]),resolve([{...base,target_url:base.target_url+'&notesId=custom'}]),resolve([{...base,expires_at:'2027-01-01'}]),resolve([{...base,record_id:'another'}]),resolve([{...base,target_url:base.target_url.replace('baruchezon.github.io','example.com')}]),resolve([base],'3000',{prefillToken:'bad'}),resolve([{...base,target_url:base.target_url+'&oneTimePayment=1000'}])]) assert.equal(out.status,'review_required');
});
