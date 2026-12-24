const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../js/estate-findings.js'),P=require('../js/estate-planning.js'),L=require('../js/estate-plan-list.js');
const file={id:'fixtureFile101',name:'היתר.pdf',section:2,modified:'2023-09-01'};
const p={market:'IL',block:1,parcel:2};
const source={file_id:file.id,modified:file.modified,passages:[
 {part:'עמוד 1',text:'היתר בניה מספר 88\nבניה חדשה 1/2 גוש/חלקה'},
 {part:'עמוד 1',text:'מותר להקים במקום המתואר לעיל\n.1הריסת בניין מגורים המכיל 4יח"ד\n.2הקמת בניין מגורים חדש בן 5קומות עבור 12יח"ד'}]};
test('Scoped demolition units are separate from new units and block unreliable surplus estimates',()=>{
 const documents=E.scan(p,[file],[source]);
 assert.deepEqual(documents.hits.map(x=>[x.key,x.value]),[['old','4'],['permitted','12']]);
 const geo={crossCheck:{findings:{old:{value:'5'}}}};
 const m=P.status({p,documents,geo},E);assert.ok(m.conflict);assert.equal(m.delta,null);
 assert.equal(E.scan({...p,parcel:1},[file],[source]).hits.length,0);
 assert.equal(E.scan(p,[{...file,modified:'2024-01-02'}],[source]).hits.length,0);
});
test('Physical files precede reference links and generated reports are excluded',()=>{
 const publicOrigin='https://gisn.tel-aviv.gov.il/taba_raster/7.pdf';
 const rows=L.list({E,inventory:[{...file,publicOrigin},{...file,id:'fixtureFile102',state:'generated'}],geo:{entries:[{number:'404',url:'https://example.com/'}]}});
 assert.equal(rows.length,2);assert.equal(rows[0].file.id,file.id);assert.equal(rows[0].source,'עיריית תל אביב יפו');
});
