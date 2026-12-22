import assert from 'node:assert/strict';
import {test} from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import W from '../js/whatsapp-api.js';
const w={...W,esc:s=>String(s).replaceAll('<','&lt;')};
vm.runInNewContext(readFileSync(new URL('../js/wa-tracking.js',import.meta.url),'utf8'),{window:{BSDWhatsApp:w},document:{}});
const d=w.delivery,m={id:'a',created_at:'2026-12-22T11:14:56Z',status:'sent'},t=Date.parse(m.created_at);
test('no false delivery, two minute threshold, no reminders after a receipt or failure',()=>{
  assert.equal(d.describe(m,t+119999).delayed,false);
  assert.equal(d.describe(m,t+120000).delayed,true);
  for(const status of ['delivered','read','failed','refused','simulated'])assert.equal(d.describe({...m,status},t+200000).delayed,false);
  assert.equal(d.describe({...m,is_test:true},t+200000).delayed,false);
  assert.doesNotMatch(d.describe(m).title,/נמסרה|נקראה/);
});
test('receipt timeline uses Israel time and actual events only',()=>{
  assert.match(d.time(m.created_at),/13:14:56/);
  assert.doesNotMatch(d.describe({...m,status:'read'}).timeline,/קריאה/);
  assert.match(d.describe({...m,status:'read',read_at:m.created_at}).timeline,/קריאה/);
  assert.doesNotMatch(d.line({...m,error_code:'<script>'}),/<script>/);
  assert.doesNotMatch(d.checkText({check:'unavailable'}),/אומת מול/);
});
