import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const req=createRequire(import.meta.url);
const sheet=req('../js/meetingPrepSheet.js');
const read=p=>readFileSync(p,'utf8');
const scope={};
vm.runInNewContext(read('js/businessMeetingReport.js'),scope);
const report=scope.BizMeetingReport;
test('different sectors get specific prompts and existing card data',()=>{
 for(const [field,wanted,unrelated] of [['חנות מתנות','מלאי איטי','צבר הזמנות'],['מפעל','צבר הזמנות','משלוחים ועמלות'],['מגרש','בעלות וזכויות','כשרות']]){
  const business={field,employees_count:4};
  const fields=report.guide(business,sheet.buildMeetingSheet({business}));
  assert.ok(fields.some(f=>f.label===wanted));
  assert.ok(!fields.some(f=>f.label===unrelated));
  assert.equal(fields.find(f=>f.label==='עובדים').value,'4');
 }
});
test('report includes extra answers and no raw transcript or internal notes',()=>{
 const obj={summary:'סיכום',fields:[{label:'ציוד ייחודי',value:'מלגזה'}],raw_transcript:'hidden',notes:'hidden'};
 const text=JSON.stringify(report.sections(obj));
 assert.ok(text.includes('מלגזה'));assert.ok(!text.includes('hidden'));
});
test('long RTL summary and extra facts paginate without clipping',()=>{
 const pages=[];let draw=[];
 const ctx={scale(){},fillRect(){},measureText(t){return {width:t.length*12}},fillText(t,x,y){assert.ok(y<1100 && y>=0);draw.push(t)}};
 report.draw({getContext(){return ctx}},{summary:'עסק לדוגמה '.repeat(500),fields:[{label:'שכירות',value:'תנאים '.repeat(700)+'סוף'}],next:'בוצע'},'עסק','26.12.2026',()=>{pages.push(draw);draw=[]});
 assert.ok(pages.length>4);assert.ok(pages.flat().includes('בוצע'));assert.ok(pages.flat().join(' ').includes('סוף'));
});
test('capture parts keep the same microphone and do not lose the final data event',()=>{
 let timer;const events=[],parts=[];
 class Recorder{
  constructor(stream){assert.equal(stream,42);this.i=parts.length;parts.push(this)}
  start(){events.push('start'+this.i);this.state='recording'}
  stop(){events.push('stop'+this.i);this.state='inactive';this.ondataavailable({data:{size:42}});this.onstop()}
 }
 const ctx={MediaRecorder:Recorder,setTimeout:f=>timer=f,clearTimeout:()=>{}};
 const src=read('js/businessMeetingRecord.js').replace('root.BizMeetingRecord={mount,start}', 'root.test={capture,path}');
 vm.runInNewContext(src,ctx);
 const stop=ctx.test.capture(42,'audio/webm',(i,j)=>events.push('data'+i+j),(i,n)=>events.push('end'+i+n),()=>assert.fail());
 timer();assert.equal(stop(),2);
 assert.deepEqual(events,['start0','start1','stop0','data00','end01','stop1','data10','end11']);
 assert.equal(ctx.test.path({id:'r',ext:'webm'},12),'r/012.webm');
});
test('business tab keeps prep buttons, historical records and guards card changes',()=>{
 const html=read('businesses.html');
 for(const item of ['bmStart','bmHistory','BSDMeetingPrep.open','BSDMeetingSheet.openFromBusiness','box.dataset.request !== token','viewStandaloneMeetingPdf'])assert.ok(html.includes(item));
 const src=read('supabase/functions/business-meeting-record/index.ts');
 assert.ok(!src.includes('.remove('));
 for(const item of ['auth.getUser()', 'has_full_business_access','can_record===false','finish_business_record','lease','EdgeRuntime.waitUntil'])assert.ok(src.includes(item));
});
