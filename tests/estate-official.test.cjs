'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {capacity}=require('../js/estate-official.js');
const {answer}=require('../js/estate-qa.js');
test('Rights calculations respect net area, rounding, and separate balconies',()=>{
 const rule={min:500,max:810,density:17,main:110,balcony:14};
 assert.deepEqual(capacity('799',rule),{units:14,area:1540,outdoor:196});
 assert.deepEqual(capacity('794',rule),{units:13,area:1430,outdoor:182});
 assert.equal(capacity('794.1176',rule).units,13);
 assert.equal(capacity('794.1177',rule).units,14);
 assert.equal(capacity('500',rule).units,9);
 for(const n of ['','-1',Infinity,811,'1e3',499.9])assert.equal(capacity(n,rule),null);
});
test('Answer uses the reviewed location and does not attach findings to a moved asset',()=>{
 const p={market:'IL',city:'א',street:'ב',house:'1',block:'100',parcel:'4'};
 const asset={payload:p,authority:{inputs:{...p},summary:{rights:'בדיקת זכויות',conclusion:'מותנה',block:'100',parcel:'4'},checked_at:'2026-12-01'}};
 assert.equal(answer('האם אפשר לבנות 14 דירות?',{asset}).out[0],'מותנה');
 asset.payload.parcel='5';assert.ok(!answer('מה זכויות הבנייה?',{asset}).out.includes('מותנה'));
});
