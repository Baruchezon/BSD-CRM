const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const w={};vm.runInNewContext(fs.readFileSync(__dirname+'/../js/outreach-report.js','utf8'),{window:w});
const R=w.BSDOutreachReport;
test('weekly contact summary only includes the seven local dates, no seller or buyer private text',()=>{
 const row={contact_name:'דנה בדיקה',status:'ממתינים לתשובה',notes:[
 {stage:'נשלח חומר',date:'2026-12-27',text:'פנייה יזומה לקונה קיים בוואטסאפ. Private'},
 {stage:'פנינו',date:'2026-12-24',text:'פנייה יזומה ללקוח VIP בוואטסאפ.'}]};
 const text=R.weekly([row],false,new Date('2026-12-31T17:30Z'));
 assert.match(text,/דנה/);assert.match(text,/תקציר אנונימי/);assert.doesNotMatch(text,/Private|בדיקה|VIP/);
 assert.equal(R.weekly([row],false,new Date('2027-01-04T05:00Z')),'');
});
test('report displays independent status and avoids inserting markup',()=>{
 const h=R.html([{first_name:'<script>',kind:'followup',progress:'replied',touches:2,vip:true,contact_day:'2026-12-27'}]);
 assert.match(h,/התקבלה תגובה/);assert.match(h,/2 פניות/);assert.match(h,/VIP/);assert.doesNotMatch(h,/<script>/);
});

test('054 handoff is not a confirmed send; identifies VIP safely',()=>{
 const h=R.weekly([{contact_name:'דוד לוי',status:'הוכנה פנייה',notes:[{stage:'הוכנה פנייה',date:'2026-12-27',text:'פנייה יזומה ללקוח VIP בוואטסאפ. הוכנה הודעה.'}]}],false,new Date('2026-12-27T17:30Z'));
 assert.match(h,/דוד/);assert.match(h,/לקוח VIP/);assert.match(h,/השליחה טרם אומתה/);assert.doesNotMatch(h,/שלחנו|לוי/);
});
