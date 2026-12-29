'use strict';
// Large professional reports are a presentation of the immutable engine result.
// Identical comparison/profile records may share references; unit identities never do.
const M=require('./engines/money.cjs'),Snap=require('./report-snapshot.cjs'),{LEGACY_ROWS}=require('./engines/cohort-limits.cjs');
const arr=x=>Array.isArray(x)?x:[],large=r=>r?.ready===true&&r.professional?.schema==='professional-v1'&&arr(r.mix).length>LEGACY_ROWS;
const fail=x=>{throw Object.assign(Error(x),{status:422})},e=x=>String(x??'').replace(/[&<>"]/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[v]));
const n=x=>Number.isFinite(x)?new Intl.NumberFormat('he-IL',{maximumFractionDigits:2}).format(x):'לא תועד',cash=x=>n(x)+' ₪';
const table=(cols,rows)=>'<table><thead><tr>'+cols.map(x=>'<th>'+e(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+e(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const kinds={owner:'תמורת בעלים',sale:'דירת יזם',garden:'דירת גן',roof:'דירת גג',commercial:'מסחר',extra:'תקבול נוסף'},taxes={gross:'כולל מע״מ',net:'לפני מע״מ',exempt:'פטור שהוזן'};
function groups(r){
 const groups=new Map();for(const x of r.mix){const key=x.kind+'|'+x.tax;let g=groups.get(key);if(!g){g={label:(kinds[x.kind]||x.kind)+' · '+(taxes[x.tax]||'ללא מכר'),count:0,area:0,outside:0,gross:0,net:0};groups.set(key,g)}g.count+=x.count;g.area=M.sum([g.area,M.ratio([x.count,x.area])]);g.outside=M.sum([g.outside,M.ratio([x.count,x.outside])]);g.gross=M.sum([g.gross,x.gross]);g.net=M.sum([g.net,x.net])}
 const out=[...groups.values()];if(M.sum(out.map(x=>x.gross))!==r.d.gross||M.sum(out.map(x=>x.net))!==r.d.net||out.reduce((a,x)=>a+x.count,0)!==r.mix.length)fail('תמצית תמהיל מורחב אינה תואמת תוצאה');return out;
}
const grouped=(r)=>'<p>סיכום לפי סוג ובסיס מע״מ. שטחים וסכומים מצטברים, לא ליחידה; פירוט כל יחידה וההשוואות בדוח המלא.</p>'+table(['סוג / מע״מ','כמות','שטח פנים / חוץ מצטבר','ברוטו','נטו'],groups(r).map(x=>[x.label,n(x.count),n(x.area)+' / '+n(x.outside)+' מ״ר',cash(x.gross),cash(x.net)]));
function records(r){
 // Only exact equality over the entire record allows a shared reference.
 // No approximate numeric/time/source matching. Retain insertion order.
 const dict=(prefix)=>{const byHash=new Map(),rows=[];return {rows,add(value){const key=Snap.hash(value);if(byHash.has(key))return byHash.get(key);const id=prefix+(rows.length+1);byHash.set(key,id);rows.push({id,value});return id}}};
 const prices=dict('P'),comps=dict('C'),ids=new Set(),byId=new Map();
 for(const x of arr(r.professional?.pricing)){if(!x.unitId||byId.has(x.unitId))fail('מזהה מחיר כפול');byId.set(x.unitId,x)}
 const units=r.mix.map((x,i)=>{if(!x.unitId||ids.has(x.unitId)||x.count!==1)fail('זהות יחידה בתמהיל מורחב אינה תקינה');ids.add(x.unitId);const price=byId.get(x.unitId);if(!['owner','extra'].includes(x.kind)&&(!price||price.index!==i||price.grossUnitPrice!==x.gross))fail('תמחור יחידה אינו תואם לתמהיל');if(['owner','extra'].includes(x.kind)&&price)fail('תמחור שאינו מכר יחידה');let ref=null;
  if(price){const {index,unitId,label,rows,...profile}=price;const comparisonRefs=rows.map(z=>comps.add(z));ref=prices.add({...profile,comparisonRefs})}return {unit:x,ref}});
 if(byId.size!==units.filter(x=>x.ref).length)fail('תמחור שאינו משויך ליחידה');groups(r);return {units,profiles:prices.rows,comparables:comps.rows};
}
const parts=x=>arr(x?.parts).map(z=>z.kind+' '+n(z.area)+'→'+n(z.equivalent)+'; מקדם ראשון '+n(z.rule?.firstFactor)+' עד '+n(z.rule?.firstM2)+', שולי '+n(z.rule?.marginalFactor)+'; '+String(z.rule?.source||'')).join(' | '),amen=x=>['parking','storage'].map(k=>{const a=x?.[k];return a?k+' '+a.mode+' '+n(a.quantity)+'×'+cash(a.grossUnitValue)+' = '+cash(a.amount)+'; '+String(a.source||''):''}).filter(Boolean).join(' | ');
function appendix(r){
 const {units,profiles,comparables}=records(r);
 const sections=(title,cols,rows,chunk=90)=>{let s='';for(let i=0;i<rows.length;i+=chunk){s+='<section data-page-break="true"><h2>'+e(title+' · '+(i+1)+'–'+Math.min(i+chunk,rows.length)+' / '+rows.length)+'</h2>'+table(cols,rows.slice(i,i+chunk))+'</section>'}return s};
 const unitRows=units.map(({unit:x,ref})=>[x.unitId+' · '+x.label,(kinds[x.kind]||x.kind)+' · '+(taxes[x.tax]||'ללא מכר')+' · '+n(x.area)+' / '+n(x.outside)+' מ״ר',cash(x.gross),cash(x.net),ref||('לא מכר פרטני · '+String(x.source||'לא תועד')+(Number.isFinite(x.existingArea)?' · שטח קיים '+n(x.existingArea):''))]);
 const profileRows=profiles.map(({id,value:x})=>[id+' · '+x.asOf,'קומה '+n(x.subject.floor)+'; פנים '+n(x.subject.interior)+'; חוץ '+n(x.subject.externalArea)+'; אקוו׳ '+n(x.subject.equivalent)+'; '+x.subject.areaBasis+' · '+x.subject.areaSource+' | '+parts(x.subject)+' | '+amen(x.subject.amenities),'₪ למ״ר אקוו׳ '+n(x.rate)+'; בסיס '+cash(x.base)+'; התאמת קומה '+cash(x.floorAdjustment)+'; מכר '+cash(x.grossUnitPrice)+'; '+String(x.source||'')+(x.plannedContractDate?' · חוזה מתוכנן '+x.plannedContractDate+' '+x.plannedContractSource:'')+' | השוואות '+x.comparisonRefs.join(', ')]);
 const compRows=comparables.map(({id,value:x})=>[id+' · '+x.id+' · '+x.date+' · '+x.address+' · '+x.location+' · '+x.locationMatch+' · '+String(x.source||''),'קומה '+n(x.floor)+'; פנים '+n(x.area?.interior)+'; אקוו׳ '+n(x.equivalentArea)+'; '+x.area?.areaBasis+' · '+x.area?.areaSource+' | '+parts(x.area)+' | '+amen(x.amenities),'מכר '+cash(x.gross)+'; מנורמל קומה '+cash(x.floorNormalizedGross)+'; מתואם '+cash(x.normalizedGross)+'; ₪ למ״ר '+n(x.grossPerEquivalentM2)+'; משקל '+n(x.weight)+' '+(x.weightReason||'')+'; '+arr(x.featureAdjustments).map(z=>z.kind+' '+cash(z.grossAdjustment)+' ('+z.source+')').join(' | ')]);
 return '<section data-page-break="true"><h2>נספח יחידות והשוואות מלא</h2><p>'+e(units.length+' יחידות/תקבולים נפרדים · '+profiles.length+' פרופילי מחיר מדויקים · '+comparables.length+' רשומות השוואה מדויקות. כל הפניה P מצביעה לפרופיל אחד; כל הפניה C מצביעה לרשומת השוואה אחת. ערכים זהים לחלוטין חולקים הפניה בלבד; מזהי יחידות נשמרים בנפרד.')+'</p>'+grouped(r)+'</section>'+sections('יחידות · כל הרשומות',['מזהה / תיאור','סוג / שטח','ברוטו','נטו','פרופיל'],unitRows)+sections('פרופילי תמחור',['מזהה','שטח / נלווים','חישוב / השוואות'],profileRows,50)+sections('עסקאות סגורות · כל הרשומות',['מזהה / מקור','שטח / נלווים','מחיר / התאמות'],compRows,40);
}
module.exports={large,groups,grouped,records,appendix};
