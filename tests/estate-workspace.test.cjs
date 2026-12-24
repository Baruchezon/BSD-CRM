const test=require('node:test'),assert=require('node:assert/strict');
const {build}=require('../js/estate-intake'),E=require('../js/estate-findings'),{answer}=require('../js/estate-qa');
const v={city:'יישוב',street:'רחוב',house:'1',origin:'lawyer',method:'buildFirst',contact:'משרד',deal:'study',old:'12',total:'22'};
const p=build({},v,[],'2026-01-01');
test('Intake stores supplied information separately from rights and underwriting',()=>{
 assert.equal(p.type,'renewal');assert.equal(p.subtype,'evacuation');assert.equal(p.intake.method,'buildFirst');
 assert.equal(p.origin,'other');assert.equal(p.intake.origin,'lawyer');assert.equal(p.intake.old,'12');
 assert.equal(p.intake.people,'');assert.equal(p.intake.returns,'');assert.equal(p.renewal,undefined);
 assert.throws(()=>build({},{...v,old:'3.7'},[]));assert.throws(()=>build({},{...v,city:' '},[]));
 assert.throws(()=>build({},{...v,deal:'combo'},[]));assert.throws(()=>build({},{...v,origin:''},[]));
 assert.throws(()=>build(p,{...v,street:'אחר'},[]));
});
test('A registered broker keeps correct identity. No missing count becomes zero.',()=>{
 const a=build({},{...v,agentId:'a',origin:'agent',old:''},[{id:'a',title:'בדיקה'}],'2026-01-02');
 assert.equal(a.agentId,'a');assert.equal(a.origin,'agent');assert.equal(E.prefill(a,{}).old,undefined);
});
test('Only explicit labels and current pages of the single matching parcel are compared',()=>{
 const asset={...p,block:'17',parcel:'2'};
 const f={id:'file000000000',name:'test',state:'indexed',modified:'a'},s={file_id:f.id,modified:'a',passages:[{part:'1',text:'גוש 17 חלקה 2\nמספר דירות קיימות: 8\nדירות תמורה 7\nדירות במצב המוצע 13\nמספר דיירים קיימים 16\nשטח עיקרי מוצע 200.50 מ״ר'}]};
 const docs=E.scan(asset,[f],[s]);assert.equal(docs.hits.length,5);
 const rows=E.rows({p:asset,documents:docs});assert.equal(rows.old.conflict,true);
 assert.equal(rows.old.received,'12');assert.equal(rows.old.submitted[0].value,'8');assert.equal(rows.people.confirmed,undefined);
 assert.equal(rows.total.found.length,0);
 for(const x of [{...s,modified:'b'},{...s,passages:[{text:s.passages[0].text+'\nחלקה 3'}]},{...s,passages:[{text:s.passages[0].text.replace('חלקה 2','חלקה 3')}]}])assert.equal(E.scan(asset,[f],[x]).hits.length,0);
 assert.equal(E.scan(asset,[{...f,state:'generated'}],[s]).hits.length,0);
});
test('No record conflates dwellings with residents or gross lot with buildable area',()=>{
 const s={area:600,existingUnits:{value:3,source:'בקשה'}};
 assert.equal(E.prefill(p,s).old,undefined);
 const empty={...p,intake:{}};assert.deepEqual(E.prefill(empty,s),{old:'3'});
 const x=answer('כמה דיירים קיימים',{asset:{payload:empty,authority:{summary:s}}});assert.ok(x.out[0].includes('רשימת אכלוס'));
 assert.equal(E.rows({p:empty,s,official:{rows:[{buildings:['1','2'],state:'ok'}]}}).buildingFile.confirmed,undefined);
});
