import { authorizeSaleFiles } from './authorize-sale-files.ts';
import { evaluateSaleFileAccess } from './sale-file-send-rules.js';
import { UUID_RE, safeFilename } from './whatsapp.ts';
export async function saleFiles(db:any, actor:string, r:any, biz:string, ids:string[]) {
 const type=r.table==='businesses'?'owner':r.table==='brokers'?'broker':'buyer';
 if(!UUID_RE.test(biz)||!Array.isArray(ids)||ids.length<1||ids.length>30||ids.some(i=>!UUID_RE.test(i))||
   (type==='owner'&&biz!==r.id)||!await authorizeSaleFiles(db,actor,biz,type,r.id,ids))return null;
 const {data:files,error}=await db.from('business_sale_files').select('id,storage_path,file_name,confidentiality_level,document_type').eq('business_id',biz).eq('status','active').in('id',ids);
 if(error||!files?.length||files.some((f:any)=>![1,2].includes(Number(f.confidentiality_level)))||
 !evaluateSaleFileAccess({recipientType:type,agreementStatus:r.agreement_status,file_ids:ids,files}).ok)return null;
 return files.map((f:any)=>({path:f.storage_path,name:safeFilename(f.file_name,'document.pdf'),biz,id:f.id}));
}
