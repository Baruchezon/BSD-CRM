import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {cardEvidence,combineExtractions} from '../supabase/functions/business-card-brief/lib.js';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const row={year:2024,period:'full',source:'דוח כספי',revenue:1560,operating_profit:0,net_profit:-20,pretax:5,gross_profit:400};
function extract(rows,omitted=[]){
  const parts=[{financial_years:rows}];
  return cardEvidence(parts,combineExtractions(parts),[],omitted);
}
test('keep profit concepts separate and preserve zero, loss and periods',()=>{
  const {years}=extract([row,{...row,period:'partial',revenue:10}]);
  assert.equal(years.length,2);
  assert.deepEqual(years[0],row);
  assert.equal(years[1].revenue,10);
});
test('do not save figures with no period, an estimate, unread source or conflict',()=>{
  assert.equal(extract([{...row,period:'unspecified'}]).years.length,0);
  assert.equal(extract([{...row,source:'דוח תחזית לשנה הבאה'}]).years.length,0);
  assert.equal(extract([row],['קובץ חסר']).years.length,0);
  const [y]=extract([row,{...row,net_profit:22}]).years;
  assert.equal(y.net_profit,undefined);
  assert.equal(y.operating_profit,0);
});
test('require traceable intake text and reject conflicting quotes',()=>{
  const quote='שכירות 4500 ₪ לחודש';
  const items=[{field:'rent',quote},{field:'hours',quote:'עד חצות'}];
  const pick=()=>cardEvidence([{facts:items}],{financial_years:[]},['פגישה 1\n'+quote],[]).details;
  assert.deepEqual(pick(),{rent:quote});
  items.push({field:'rent',quote:'שכירות 3500 ₪ לחודש'});
  assert.deepEqual(pick(),{});
});
test('viewer checks the exact row before navigation and rejects non Drive identifiers',async()=>{
  for(const data of ['validDriveId001','https://another.example/',null]){
    let target='',closed=false;
    const window={open:()=>({close(){closed=true},location:{replace(url){target=url}}}),alert(){},supabaseClient:{rpc:async(name,p)=>{
      assert.equal(name,'verified_signed_drive_file');assert.equal(p.p_id,'a');assert.equal(p.p_table,'businesses');return {data};
    }}};
    vm.runInNewContext(read('js/signed-view.js'),{window});
    await window.BSDSignedView.open('businesses','a',{});
    assert.equal(target,data==='validDriveId001'?'https://drive.google.com/file/d/validDriveId001/view':'');
    assert.equal(closed,!target);
  }
});
