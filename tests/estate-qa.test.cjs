const {test}=require('node:test'),assert=require('node:assert/strict');
const {answer}=require('../js/estate-qa');
const ctx={sources:[{title:'דוגמה',file_id:'abcdefghijklmn',notes:[
 {unit:12,floor:3,rooms:4,area:88,extra:16,outdoor:'מרפסת',direction:'צפון',page:9,price:3000000},
 {floor:3,total:410,main:330,service:80,balcony:30,count:4,page:2},
 {topic:'elevator',body:'המספר אינו מאומת',page:8}]}]};
test('Do not infer a unit from a floor or assume a missing unit',()=>{
 const a=answer('מה שטח הדירה?',ctx);
 assert.match(a.out[0],/לאיזו/);
 const u=answer('12',ctx,a.ctx);assert.match(u.out[0],/88 מ״ר/);
 assert.match(u.refs[0].link,/#page=9/);
 assert.match(answer('מה שטח המרפסת שלה?',ctx,u.ctx).out[0],/16 מ״ר/);
 assert.match(answer('מה שטח הקומה השלישית?',ctx,u.ctx).out[0],/410 מ״ר/);
 assert.doesNotMatch(answer('דירה 120',ctx).out.join(),/88 מ״ר/);
 assert.match(answer('מה שטח דירה 12 בקומה 4?',ctx).out[0],/אי התאמה/);
});
test('Missing data, building context, and different assets',()=>{
 assert.match(answer('כמה מעליות יש?',ctx).out[0],/אינו מאומת/);
 assert.match(answer('כמה חדרים בדירה 12?',{}).out[0],/לא מצאתי/);
 assert.doesNotMatch(answer('מה הצבע של דירה 12?',ctx).out[0],/88 מ״ר/);
 assert.match(answer('כמה חדרים יש?',{asset:{payload:{rooms:3}}}).out[0],/3 חדרים/);
});
test('New source conflict remains visible without resolving ambiguity',()=>{
 const inventory=[1,2].map(value=>({id:String(value),name:'קובץ '+value,searchable:true,facts:[{name:'מעליות',value,page:3}]}));
 const a=answer('כמה מעליות?',{inventory});assert.match(a.out[0],/ערכים שונים/);assert.equal(a.refs.length,2);
});
