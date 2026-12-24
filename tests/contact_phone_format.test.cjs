const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const examples = [
  ['+972 54 1234567','054-1234567'],
  ['972-52-1234567','052-1234567'],
  ['00972 (0)77 1234567','077-1234567'],
  ['+972 3 1234567','03-1234567'],
  ['0541234567','054-1234567'],
  ['\u200f+972\u00a053\u20111234567','053-1234567'],
  ['+357 99123456','+357 99123456'],
  ['+972 54 123','+972 54 123']
];
for(const page of ['businesses.html','leads.html','leads-hub.html','brokers.html','training-admin.html','businesses-preview.html','vip-admin.html']){
  const src=fs.readFileSync(path.join(root,page),'utf8');
  const fmt=src.match(/function fmtPhone\(phone\)\{[\s\S]*?^\}/m)?.[0];
  assert.ok(fmt,page);
  const wa=src.match(/function waPhoneDigits\(phone\)\{[\s\S]*?^\}/m)?.[0];
  const f=new Function(fmt+';'+(wa||'')+';return {fmtPhone,wa:typeof waPhoneDigits==="function"?waPhoneDigits:null}')();
  for(const [raw,expected] of examples)assert.equal(f.fmtPhone(raw),expected,page);
  if(f.wa){
    assert.equal(f.wa('054-1234567'),'972541234567',page);
    assert.equal(f.wa('+972 (0)54 1234567'),'972541234567',page);
    assert.equal(f.wa('00972-52-1234567'),'972521234567',page);
    assert.equal(f.wa('+972 54 123'),null,page);
  }
}
const w=require('../js/whatsapp-api.js');
assert.equal(w.fmtPhone('0541234567'),'054-1234567');
assert.equal(w.fmtPhone('972541234567'),'054-1234567');
assert.equal(w.fmtPhone('97231234567'),'03-1234567');
assert.equal(w.fmtPhone('972771234567'),'077-1234567');
assert.equal(w.normalize077('054-1234567'),'972541234567');
const f=require('../js/followup-center.js');
assert.equal(f.displayPhone('+972 54 1234567','IL'),'054-1234567');
assert.equal(f.displayPhone('+357 99123456','CY'),'+357 99123456');
assert.equal(f.localPhone('054-1234567'),'0541234567');
console.log('PASS: Israeli contact display and provider destination normalization');
