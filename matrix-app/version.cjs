'use strict';
const EPOCH='2026-12-24';
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
function businessDay(now=new Date()){
 const p=Object.fromEntries(fmt.formatToParts(now).map(x=>[x.type,x.value]));
 const d=new Date(Date.UTC(+p.year,+p.month-1,+p.day));
 if(+p.hour<6)d.setUTCDate(d.getUTCDate()-1);
 return d.toISOString().slice(0,10)
}
function displayVersion(releaseDay,minor,now=new Date()){
 const day=businessDay(now),major=Math.max(1,Math.round((Date.parse(day)-Date.parse(EPOCH))/86400000)+1);
 return {version:major+'.'+(day===releaseDay?minor:0),day,date:day.split('-').reverse().join('.')};
}
function nextMinor(day,previous){return previous===null?(day===EPOCH?0:1):previous+1}
module.exports={EPOCH,businessDay,displayVersion,nextMinor};
