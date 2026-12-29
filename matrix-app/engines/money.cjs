'use strict';
// Convert finite decimal inputs to exact rational, round currency to agorot.
// No floating-point comparison of profit thresholds; tie rounding away from zero.
function fraction(v){
 if(typeof v!=='number'||!Number.isFinite(v))return null;
 let [mantissa,exp='0']=String(v).toLowerCase().split('e'),neg=mantissa.startsWith('-');
 if(neg)mantissa=mantissa.slice(1);
 const [whole,decimal='']=mantissa.split('.');
 const scale=decimal.length-Number(exp),digits=BigInt(whole+decimal);
 return scale>=0?[(neg?-digits:digits),10n**BigInt(scale)]:[(neg?-digits:digits)*10n**BigInt(-scale),1n];
}
function divide(n,d,mode='nearest'){
 if(d<0n){n=-n;d=-d}
 if(d===0n)return null;
 const neg=n<0n,a=neg?-n:n,q=a/d,r=a%d;
 const extra=mode==='nearest'?2n*r>=d:mode==='floor'?neg&&r>0n:!neg&&r>0n;
 return (neg?-1n:1n)*(q+(extra?1n:0n));
}
function cents(v,mode='nearest'){
 const f=fraction(v);
 return f?divide(f[0]*100n,f[1],mode):null;
}
const fromCents=c=>c===null?NaN:Number(c)/100;
const money=v=>fromCents(cents(v));
function ratio(products,divisor=1,mode='nearest'){
 let n=100n,d=1n;
 for(const v of products){const f=fraction(v);if(!f)return NaN;n*=f[0];d*=f[1]}
 const f=fraction(divisor);if(!f||!f[0])return NaN;
 return fromCents(divide(n*f[1],d*f[0],mode));
}
// Sum unrounded decimal products, then round the resulting line once.
function productsSum(products){
 let n=0n,d=1n;
 for(const terms of products){
  let a=1n,b=1n;
  for(const v of terms){const f=fraction(v);if(!f)return NaN;a*=f[0];b*=f[1]}
  n=n*b+a*d;d*=b;
 }
 return fromCents(divide(n*100n,d));
}
function sum(xs){
 let value=0n;
 for(const x of xs){const c=cents(x);if(c===null)return NaN;value+=c}
 return fromCents(value);
}
function boundary(net,cost,target){
 const n=cents(net),c=cents(cost),t=fraction(target);
 if(n===null||c===null||!t||c<=0n||n<0n||target<0)return null;
 const denominator=100n*t[1]+t[0];
 const cap=divide(n*100n*t[1],denominator,'floor');
 const required=divide(c*denominator,100n*t[1],'ceil');
 return {meets:n*100n*t[1]>=c*denominator,maxCost:fromCents(cap),requiredNet:fromCents(required),headroom:fromCents(cap-c)};
}
function maxCash(net,cost,target,financing){
 const b=boundary(net,cost,target);
 if(!b||!Number.isFinite(financing)||financing<1)return null;
 const room=cents(b.headroom);if(room<=0n)return 0;
 // Binary search integer agorot using same rounded financing expense as outcome.
 let lo=0n,hi=room;
 while(lo<hi){const mid=(lo+hi+1n)/2n,expense=cents(ratio([fromCents(mid),financing]));if(expense!==null&&expense<=room)lo=mid;else hi=mid-1n}
 return fromCents(lo);
}
module.exports={money,ratio,productsSum,sum,cents,boundary,maxCash,fromCents};
