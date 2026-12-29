'use strict';
const old='https://matrix-bsd.onrender.com',canonical='https://matrix.bsd-bbi.co.il';
const fail=()=>Object.assign(Error('MATRIX host not configured'),{status:400});
function configured(env=process.env){
 const v=env.MATRIX_CANONICAL_ORIGIN;
 if(v===undefined||v===''||v===old)return old;
 if(v===canonical)return canonical;
 throw fail();
}
function hostOrigin(host,env=process.env){
 const selected=configured(env);
 if(host===undefined||host===null||host==='')return old;
 if(host===new URL(old).host)return old;
 if(selected===canonical&&host===new URL(canonical).host)return canonical;
 throw fail();
}
function callback(host,env=process.env){return hostOrigin(host,env)+'/api/drive/callback'}
module.exports={old,canonical,configured,hostOrigin,callback};
