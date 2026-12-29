'use strict';
const {LEGACY_ROWS,PROFESSIONAL_ROWS}=require('./engines/cohort-limits.cjs');
const NORMAL_BYTES=250000,PROFESSIONAL_BYTES=12*1024*1024;
const fail=(status,message)=>Object.assign(Error(message),{status});
async function read(req,role){
 const admin=role==='admin',limit=admin?PROFESSIONAL_BYTES:NORMAL_BYTES;
 const stated=Number(req.headers['content-length']);
 if(Number.isFinite(stated)&&stated>limit)throw fail(413,'Too large');
 // Existing stream reader remains the actual enforcement even for chunked
 // requests; client headers are never trusted as the measured size.
 if(!String(req.headers['content-type']||'').includes('application/json'))throw fail(415,'JSON required');
 let size=0;const buffers=[];for await(const chunk of req){const b=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);size+=b.length;if(size>limit)throw fail(413,'Too large');buffers.push(b)}
 let b;try{b=JSON.parse(Buffer.concat(buffers));if(!b||Array.isArray(b)||typeof b!=='object')throw Error()}catch{throw fail(400,'Invalid JSON')}
 const professional=admin&&b.model?.professional?.schema==='professional-v1';
 if(size>NORMAL_BYTES&&!professional)throw fail(413,'Too large');
 if(professional&&Array.isArray(b.model.mix)&&b.model.mix.length>PROFESSIONAL_ROWS)throw fail(413,'יותר מ-1,000 שורות יחידות מקצועיות');
 if(!professional&&Array.isArray(b.model?.mix)&&b.model.mix.length>LEGACY_ROWS)throw fail(422,'תמהיל רגיל מוגבל ל-120 שורות');
 return b;
}
module.exports={read,NORMAL_BYTES,PROFESSIONAL_BYTES};
