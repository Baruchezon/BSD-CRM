'use strict';
(()=>{
 async function request(path,data){try{let r=await fetch(path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),credentials:'same-origin',cache:'no-store'});if(r.status===401){location.replace('/');return {data:null,error:{code:'401'}}}return await r.json()}catch{return {data:null,error:{code:'MATRIX_NETWORK'}}}}
 class Query{
  constructor(table){this.q={table,select:'*',filters:[],orders:[],from:0,to:299};this.mutation=false}
  select(v='*'){this.q.select=v;return this}
  eq(column,value){this.q.filters.push({op:'eq',column,value});return this}
  neq(column,value){this.q.filters.push({op:'neq',column,value});return this}
  in(column,value){this.q.filters.push({op:'in',column,value});return this}
  is(column,value){this.q.filters.push({op:'is',column,value});return this}
  not(column,operator,value){this.q.filters.push({op:'not',column,operator,value});return this}
  or(value){this.q.filters.push({op:'or',value});return this}
  ilike(column,value){this.q.filters.push({op:'ilike',column,value});return this}
  gt(column,value){this.q.filters.push({op:'gt',column,value});return this}
  gte(column,value){this.q.filters.push({op:'gte',column,value});return this}
  lt(column,value){this.q.filters.push({op:'lt',column,value});return this}
  lte(column,value){this.q.filters.push({op:'lte',column,value});return this}
  order(column,options={}){this.q.orders.push({column,ascending:options.ascending!==false});return this}
  range(from,to){this.q.from=from;this.q.to=to;return this}
  limit(n){this.q.to=this.q.from+n-1;return this}
  single(){this.q.single='one';return this}
  maybeSingle(){this.q.single='maybe';return this}
  insert(){this.mutation=true;return this}
  update(){this.mutation=true;return this}
  upsert(){this.mutation=true;return this}
  delete(){this.mutation=true;return this}
  then(resolve,reject){let promise=this.mutation?Promise.resolve({data:null,error:{code:'MATRIX_READONLY',message:'סביבת בדיקה בלבד: לא נשמר שינוי'}}):request('/api/legacy/read',this.q);return promise.then(resolve,reject)}
 }
 let profile=null,loaded=null;async function current(){if(!loaded)loaded=request('/api/me').then(u=>{if(u?.id&&u.role==='admin'){profile={id:u.id,full_name:u.displayName,status:'active',role:'admin',ui_language:'he',must_change_password:false};return profile}location.replace('/');return null});return loaded}
 window.requireAuth=current;
 window.supabaseClient={from:table=>new Query(table),rpc:(name,args={})=>request('/api/legacy/rpc',{name,args}),auth:{getUser:async()=>({data:{user:await current()}}),getSession:async()=>({data:{session:{user:await current()}}}),onAuthStateChange:fn=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>{await request('/api/logout',{});location.replace('/')}},functions:{invoke:async()=>({data:null,error:{code:'MATRIX_MIGRATION'}})}};
 let info=null;async function version(){try{info=await request('/api/version');paint()}catch{}}
 function paint(){const header=document.querySelector('.estate-masthead');if(!header)return;let badge=header.querySelector('.matrix-original-version');if(!badge){badge=document.createElement('div');badge.className='matrix-original-version';const v=document.createElement('strong'),d=document.createElement('time'),p=document.createElement('small');p.textContent='בדיקה · קריאה בלבד';badge.append(v,d,p);header.prepend(badge)}if(info?.version){badge.querySelector('strong').textContent='גרסה '+info.version;badge.querySelector('time').textContent=info.date}}
 new MutationObserver(paint).observe(document.getElementById('estate'),{childList:true,subtree:false});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)version()});version();
})();
