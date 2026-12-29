'use strict';
const crypto = require('node:crypto');
const {promisify}=require('node:util');
const scrypt = promisify(crypto.scrypt);
const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');
const token = () => crypto.randomBytes(32).toString('base64url');
const username = name => String(name||'').trim().toLowerCase();
const validUsername = name => /^[a-z][a-z0-9._]{2,49}$/.test(name);
const email = value => String(value??'').trim().toLowerCase();
const validEmail = value => typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const uuid = id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id||''));
function validPassword(p){return typeof p==='string'&&p.length>=8&&p.length<=128&&Buffer.byteLength(p)<=384}
async function passwordHash(p){
 if(!validPassword(p))throw Error('invalid password');
 const salt=crypto.randomBytes(16);
 const key=await scrypt(p,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return salt.toString('hex')+':'+key.toString('hex');
}
async function passwordVerify(p,h){
 if(!validPassword(p)||!h||!/^([0-9a-f]{32}):([0-9a-f]{128})$/.test(h))return false;
 const [salt,expected]=h.split(':');
 const key=await scrypt(p,Buffer.from(salt,'hex'),64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return crypto.timingSafeEqual(key,Buffer.from(expected,'hex'));
}
const externalEnabled = () => process.env.MATRIX_EXTERNAL_ENABLED==='true';
function userAllowed(u){return !!u&&u.enabled&&!u.archived_at&&((u.role==='admin'&&u.matrix_origin==='owner')||(externalEnabled()&&u.role==='member'&&u.matrix_origin==='matrix'&&u.permissions_configured===true))}
function sameOrigin(origin,host){try{return origin===`https://${host}`&&new URL(origin).host===host}catch{return false}}
function sessionCookie(t,maxAge=28800){return `__Host-matrix=${t}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`}
module.exports={hashToken,token,username,validUsername,email,validEmail,uuid,validPassword,passwordHash,passwordVerify,externalEnabled,userAllowed,sameOrigin,sessionCookie};
