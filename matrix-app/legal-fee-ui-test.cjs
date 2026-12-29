'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const L=require('./engines/legal-fee.cjs');
function setup(){
 function element(tag){return {tag,children:[],value:'',append(e){this.children.push(e)}}}
 const ctx={document:{createElement:element},confirm:()=>true};
 vm.createContext(ctx);
 const src=fs.readFileSync('public/original/js/matrix-zero.js','utf8');
 vm.runInContext(src.replace("import {mountProfessional,roleLinks,professionalPaths} from './matrix-professional-zero.js';\n",'').replace('export async function mount','async function mount'),ctx);
 ctx.element=element;
 return ctx;
}
const plain=o=>JSON.parse(JSON.stringify(o));
function find(parent,label){for(const e of parent.children||[]){if(e.tag==='label'&&e.children[0]?.textContent===label)return scan(e,['select','input']);const child=find(e,label);if(child)return child}}
function scan(p,tags){if(tags.includes(p.tag))return p;for(const c of p.children||[]){const x=scan(c,tags);if(x)return x}}
function choose(field,v,event='onchange'){assert.ok(field);field.value=v;field[event]()}
test('legal method defaults to manual without mutation; a canceled change retains old entries',()=>{
 const c=setup(),cell=c.element('td'),item={rate:85000,qty:1,source:'fixed synthetic evidence'};
 c.confirm=()=>false;
 assert.equal(c.legalMethodControls(cell,item,()=>assert.fail(),()=>assert.fail()),'fixed');
 choose(find(cell,'שיטת שכר משפטי יזם'),'percent_residential_sales');
 assert.deepEqual(item,{rate:85000,qty:1,source:'fixed synthetic evidence'});
 assert.equal(find(cell,'שיטת שכר משפטי יזם').value,'fixed');
});
test('switching replaces old inputs instead of reinterpreting a shekel amount as percent',()=>{
 const c=setup(),cell=c.element('td'),item={rate:85000,qty:1,source:'fixed synthetic evidence',autoBasis:'once'};
 let edits=0,renders=0;
 c.legalMethodControls(cell,item,()=>edits++,()=>renders++);
 choose(find(cell,'שיטת שכר משפטי יזם'),'percent_residential_sales');
 assert.deepEqual(plain(item),{calculation:'percent_residential_sales',payer:'buyer'});
 assert.equal(edits,1);assert.equal(renders,1);
 assert.equal(L.parse(item,12000000,14000000).errors.length>0,true);
});
test('percentage UI sends explicit rate, basis, credits, advance, in-kind and source; no extra fixed row',()=>{
 const c=setup(),row=c.element('tr'),cell=c.element('td');row.append(cell);
 const item={calculation:'percent_residential_sales',payer:'buyer'};let edits=0;
 c.legalPercentControls(row,cell,item,()=>edits++);
 assert.equal(find(row,'שיעור חוזי %').value,'');
 assert.equal(find(row,'שיעור חוזי %').max,'100');
 assert.equal(find(row,'בסיס המכר').value,'');
 assert.equal(find(row,'יחידות תמורה נוספות בעין').value,'');
 assert.equal(find(row,'תשלומי רוכשים ישירים נטו ש״ח').value,'');
 assert.equal(find(row,'מקדמות ששולמו נטו ש״ח').value,'');
 choose(find(row,'שיעור חוזי %'),'2','oninput');
 choose(find(row,'בסיס המכר'),'net');
 choose(find(row,'יחידות תמורה נוספות בעין'),'no');
 choose(find(row,'תשלומי רוכשים ישירים נטו ש״ח'),'10,000','oninput');
 choose(find(row,'מקדמות ששולמו נטו ש״ח'),'40,000','oninput');
 choose(find(row,'חוזה ותאריך + אסמכתאות תשלום'),'synthetic contract and receipts','oninput');
 assert.deepEqual(plain(item),{calculation:'percent_residential_sales',payer:'buyer',rate:'2',revenueBasis:'net',includeInKind:false,buyerPayments:'10000',advancePaid:'40000',source:'synthetic contract and receipts'});
 assert.equal(edits,6);assert.equal(row.children.length,4);
 const fee=L.parse(item,12000000,14000000);assert.deepEqual(fee.errors,[]);assert.equal(fee.contractFee,240000);assert.equal(fee.projectCost,230000);assert.equal(fee.remaining,190000);
 // Switching back clears credits and rate; neither affects a new fixed expense.
 assert.equal(c.switchLegalMethod(item,'fixed'),true);assert.deepEqual(plain(item),{calculation:'fixed',payer:'unknown'});assert.equal(L.parse(item,12000000,14000000),null);
});
test('zero group skips generic fixed row and generic automatic zeroing for percent legal, uses server values in breakdown',()=>{
 const s=fs.readFileSync('public/original/js/matrix-zero.js','utf8');
 const active=s.indexOf("if(method!=='fixed'){legalPercentControls(row,costCell,x,touch,track);continue}");
 assert.ok(active>0);assert.ok(active<s.indexOf('blank.push({x,q,rate,manual,k,src,fixedLevy})',active));
 assert.ok(s.includes('f.contractFee'));assert.ok(s.includes('f.remaining'));assert.ok(s.includes('ils(legal.amount)'));
});
