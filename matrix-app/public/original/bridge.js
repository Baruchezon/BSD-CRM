'use strict';
(()=>{
 async function request(path,data){try{let r=await fetch(path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),credentials:'same-origin',cache:'no-store'});if(r.status===401){location.replace('/');return {data:null,error:{code:'401'}}}return await r.json()}catch{return {data:null,error:{code:'MATRIX_NETWORK'}}}}
 class Query{
  constructor(table){this.q={table,select:'*',filters:[],orders:[],from:0,to:299};this.mutation=null}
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
  insert(values){this.mutation='insert';this.q.values=values;return this}
  update(values){this.mutation='update';this.q.values=values;return this}
  upsert(){this.mutation='unsupported';return this}
  delete(){this.mutation='unsupported';return this}
  then(resolve,reject){let promise=this.mutation==='unsupported'?Promise.resolve({data:null,error:{code:'MATRIX_NOT_SUPPORTED'}}):this.mutation?request('/api/legacy/write',{...this.q,operation:this.mutation}):request('/api/legacy/read',this.q);return promise.then(resolve,reject)}
 }
 let profile=null,loaded=null;async function current(){if(!loaded)loaded=request('/api/me').then(u=>{if(u?.id&&u.role==='admin'){profile={id:u.id,full_name:u.displayName,first_name:String(u.displayName||'').trim().split(/\s+/)[0]||'',status:'active',role:'admin',ui_language:'he',must_change_password:false};return profile}location.replace('/');return null});return loaded}
 window.requireAuth=current;
 window.MatrixRegistryLookup=async(id,picks)=>{const r=await fetch('/api/estate/'+encodeURIComponent(id)+'/registers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({picks}),credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(65000)});if(!r.ok)throw Error(r.status===409?'mismatch':'unavailable');return r.json()};
 window.supabaseClient={from:table=>new Query(table),rpc:(name,args={})=>request('/api/legacy/rpc',{name,args}),auth:{getUser:async()=>({data:{user:await current()}}),getSession:async()=>({data:{session:{user:await current()}}}),onAuthStateChange:fn=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>{await request('/api/logout',{});location.replace('/')}},functions:{invoke:async()=>({data:null,error:{code:'MATRIX_MIGRATION'}})}};
 let info=null;async function version(){try{info=await request('/api/version');paint()}catch{}}
 function paint(){const bar=document.querySelector('#estate main header');if(bar&&!bar.querySelector('.matrix-logout')){const exit=document.createElement('button');exit.type='button';exit.className='to360 matrix-logout';exit.textContent='יציאה מהמערכת';exit.setAttribute('aria-label','יציאה ממטריקס');exit.addEventListener('click',async()=>{exit.disabled=true;try{const res=await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',credentials:'same-origin',cache:'no-store'});if(!res.ok&&res.status!==401)throw Error();location.replace('/')}catch{exit.disabled=false;alert('לא ניתן היה להתנתק. נסה שוב.')}});const previous=bar.querySelector('a.to360');if(previous){const icon=previous.querySelector('svg');if(icon)exit.prepend(icon.cloneNode(true));previous.replaceWith(exit)}else bar.prepend(exit)}const header=document.querySelector('.estate-masthead');if(!header)return;for(const logo of header.querySelectorAll('.estate-matrix-logo,.estate-division-logo')){if(logo.dataset.dashboardLink)continue;logo.dataset.dashboardLink='1';logo.tabIndex=0;logo.setAttribute('role','button');logo.setAttribute('aria-label',logo.alt+' · ללוח הבקרה');logo.title='לוח הבקרה';const home=()=>{const button=document.querySelector('#estate aside button[data-act="home"]');if(button)button.click()};logo.addEventListener('click',home);logo.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();home()}})}let badge=header.querySelector('.matrix-original-version');if(!badge){badge=document.createElement('div');badge.className='matrix-original-version';const v=document.createElement('strong'),d=document.createElement('time');badge.append(v,d);header.prepend(badge)}if(info?.version){badge.querySelector('strong').textContent='גרסה '+info.version;badge.querySelector('time').textContent=info.date}}
 new MutationObserver(paint).observe(document.getElementById('estate'),{childList:true,subtree:false});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)version()});window.addEventListener('focus',version);setInterval(()=>{if(!document.hidden)version()},60000);version();
})();
