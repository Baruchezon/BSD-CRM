'use strict';
const W=require('./estate-write.cjs'), Drive=require('./drive.cjs');
const TABLES=new Set(['estate_records','estate_visuals','estate_sources','estate_authority_sources','estate_drawing_scales','estate_measurements','estate_tours','estate_deal_files','estate_report_jobs','broker_property_log','brokers','estate_team','estate_report_health','profiles']);
function splitSelect(s){let depth=0,cur='',out=[];for(const c of s){if(c==='(')depth++;if(c===')')depth--;if(c===','&&depth===0){out.push(cur.trim());cur=''}else cur+=c}if(cur.trim())out.push(cur.trim());return out}
function field(row,key){if(!/^[a-zA-Z_][a-zA-Z0-9_]*(?:(?:->>?)[a-zA-Z_][a-zA-Z0-9_]*)*$/.test(key))return undefined;return key.split(/->>?/).reduce((v,k)=>v!=null&&Object.hasOwn(v,k)?v[k]:undefined,row)}
function eq(a,b){return a==null&&b==null||a===b||String(a)===String(b)}
function predicate(row,f){const v=field(row,f.column),a=f.value;switch(f.op){case'eq':return eq(v,a);case'neq':return !eq(v,a);case'in':return Array.isArray(a)&&a.some(x=>eq(v,x));case'is':return a===null?v==null:eq(v,a);case'not':return f.operator==='is'&&(a===null?v!=null:!eq(v,a));case'gt':return v>a;case'gte':return v>=a;case'lt':return v<a;case'lte':return v<=a;case'ilike':return String(v??'').toLowerCase().includes(String(a??'').replaceAll('%','').toLowerCase());default:return false}}
function brokerOr(row,expression){const m=String(expression||'').match(/^broker_scope\.in\.\(estate,both\),id\.in\.\(([0-9a-f,-]+)\)$/i);if(!m)return false;return ['estate','both'].includes(row.broker_scope)||m[1].split(',').includes(row.id)}
function compare(a,b,o){const av=field(a,o.column),bv=field(b,o.column);if(av==null&&bv==null)return 0;if(av==null)return 1;if(bv==null)return -1;const cmp=av===bv?0:av>bv?1:-1;return o.ascending===false?-cmp:cmp}
function projectRow(row,select){if(select==='*'||!select)return row;let out={};for(const part of splitSelect(select)){const j=part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\(([^)]+)\)$/);if(j){out[j[1]]=row[j[1]]?projectRow(row[j[1]],j[2]):null;continue}let [alias,expr]=part.includes(':')?part.split(':',2):[part,part];if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(alias))continue;out[alias]=field(row,expr)??null}return out}
async function read(db,user,b){
 if(!TABLES.has(b.table))return {data:null,error:{code:'MATRIX_SCOPE',message:'טבלה מחוץ לתחום MATRIX'}};
 let rows=[];
 if(b.table==='profiles') rows=[{id:user.id,full_name:user.display_name,role:'admin',status:'active',ui_language:'he',must_change_password:false}];
 else if(b.table==='estate_report_health')rows=[{singleton:true,...await Drive.rootStatus()}];
 else if(b.table==='estate_team')rows=[];
 else if(W.keys[b.table])rows=await W.effective(db,b.table);
 else rows=(await db('select payload from matrix_legacy.rows where table_name=$1 order by row_key',[b.table])).rows.map(x=>x.payload);
 if(b.table==='estate_report_jobs')rows.push(...(await db('select id,asset_id,batch,report,state,reason,created_at,created_at as updated_at,asset_rev,html is not null as local_available from matrix_app.local_reports')).rows);
 if(b.table==='brokers'){
  const local=(await db("select id,first_name,last_name,phone,email,notes,office_name,city,broker_scope from matrix_app.brokers where source_id is null order by created_at,id")).rows;
  const linked=new Set((await W.effective(db,'estate_records')).filter(x=>x.kind==='asset'&&x.payload?.agentId).map(x=>x.payload.agentId));
  rows=rows.filter(x=>linked.has(x.id)).map(x=>({...x,status:'ארכיון',is_archived:true}));
  rows.push(...local.map(x=>({...x,reference_code:null,full_name:[x.first_name,x.last_name].filter(Boolean).join(' '),status:'פעיל',is_archived:false})));
 }
 if(b.table==='broker_property_log'&&rows.length){const map=new Map((await db("select payload from matrix_legacy.rows where table_name='brokers'")).rows.map(x=>[x.payload.id,x.payload]));rows=rows.map(x=>({...x,brokers:map.get(x.broker_id)||null}))}
 for(const f of Array.isArray(b.filters)?b.filters.slice(0,30):[]){rows=rows.filter(x=>f.op==='or'&&b.table==='brokers'?brokerOr(x,f.value):predicate(x,f))}
 const orders=Array.isArray(b.orders)?b.orders.slice(0,8):[];if(orders.length)rows.sort((a,b)=>{for(const o of orders){const n=compare(a,b,o);if(n)return n}return 0});
 const start=Math.max(0,Number(b.from)||0),end=Math.min(start+300,Math.max(start,Number(b.to??start+299)+1));
 let data=rows.slice(start,end).map(row=>projectRow(row,String(b.select||'*')));
 if(b.single==='one'&&data.length!==1)return {data:null,error:{code:'PGRST116',message:'לא נמצאה רשומה יחידה'}};
 if(b.single==='maybe'&&data.length>1)return {data:null,error:{code:'PGRST116',message:'נמצאו רשומות כפולות'}};
 if(b.single)data=data[0]??null;
 return {data,error:null}
}
async function rpc(db,user,b){if(b.name==='estate_access')return {data:'admin',error:null};
 if(b.name==='set_my_locale')return {data:true,error:null};
 if(b.name==='estate_search_pages'){
   const args=b.args||{},deal=args.deal,terms=Array.isArray(args.words)?[...new Set(args.words.filter(w=>typeof w==='string'&&w.length>=2&&w.length<=50).slice(0,12).map(w=>w.toLowerCase()))]:[];
   if(!/^[0-9a-f-]{36}$/i.test(String(deal))||!terms.length)return {data:[],error:null};
   const property=await W.get(db,'estate_records',deal);if(property?.kind!=='asset'||property.archived)return {data:null,error:{code:'MATRIX_SCOPE'}};
   const rows=(await db("select payload from matrix_legacy.rows where table_name='estate_sources' and payload->>'asset_id'=$1 and payload->>'active'='true'",[deal])).rows.map(x=>x.payload);
   const hits=[];for(const row of rows){if(args.source_file&&row.file_id!==args.source_file)continue;for(const page of Array.isArray(row.passages)?row.passages:[]){const value=String(page.text||''),score=terms.filter(w=>value.toLowerCase().includes(w)).length;if(score)hits.push({file_id:row.file_id,title:row.title,part:page.part,excerpt:value,score})}}
   return {data:hits.sort((a,b)=>b.score-a.score||String(a.file_id).localeCompare(String(b.file_id))||String(a.part).localeCompare(String(b.part))).slice(0,12),error:null}
 }
 if(b.name==='bsd_unified_search'){
  const q=String(b.args?.p_q||'').trim().toLowerCase();if(q.length<2)return {data:[],error:null};
  const rows=await W.effective(db,"estate_records");
  const data=rows.filter(x=>!x.archived&&['asset','investor','report','evidence'].includes(x.kind)&&[x.title,x.reference_code,x.payload?.city,x.payload?.street].some(y=>String(y??'').toLowerCase().includes(q))).slice(0,Math.min(50,Number(b.args?.p_limit)||20)).map(x=>({id:x.id,division:'estate',kind:'estate_'+x.kind,title:x.title,subtitle:x.reference_code||'',badge:x.kind==='asset'?'נכס':'רשומה',location:x.payload?.city||'נדל״ן',href:'real-estate.html?record='+x.id,is_archived:false}));
  return {data,error:null}
 }
 return {data:null,error:{code:'MATRIX_MIGRATION',message:'מנוע זה עדיין פועל במערכת המקורית; לא הופעלה פעולה בסביבת הבדיקה'}}
}
module.exports={read,rpc,field,projectRow,predicate};
