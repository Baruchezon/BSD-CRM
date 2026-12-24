/* Shared reporting invalidation: DB commits trigger refresh, never rely on event payload as data. */
(function(root){
'use strict';
function start(db, name, run, options={}){
 const scopes=options.scopes&&new Set(options.scopes), ready=options.ready||(()=>true);
 let timer=null, pending=false, running=false, stopped=false;const changed=new Set();
 const schedule=(scope)=>{
   if(scope)changed.add(scope);pending=true;
   if(stopped||timer!==null)return;
   timer=root.setTimeout(async()=>{
     timer=null;
     if(stopped||!pending)return;
     if(root.document.hidden)return;
     if(!ready()||running){schedule();return;}
     pending=false;running=true;const batch=new Set(changed);changed.clear();
     try{await run(batch); }catch(_){/* screen reports its own errors */}finally{running=false;if(pending)schedule();}
   }, 350);
 };
 const channel=db.channel('bsd-reporting-'+name+'-'+Math.random().toString(36).slice(2))
   .on('postgres_changes',{event:'INSERT',schema:'public',table:'bsd_reporting_signal'},e=>{
     if(!scopes||scopes.has(e.new?.scope))schedule(e.new?.scope);
   }).subscribe(status=>{if(status==='SUBSCRIBED')schedule();});
 const tick=()=>{if(!root.document.hidden)schedule();};
 root.document.addEventListener('visibilitychange',tick);
 root.addEventListener('online',tick);
 root.addEventListener('pageshow',tick);
 const interval=root.setInterval(tick,30000);
 return ()=>{stopped=true;root.clearTimeout(timer);root.clearInterval(interval);root.document.removeEventListener('visibilitychange',tick);root.removeEventListener('online',tick);root.removeEventListener('pageshow',tick);db.removeChannel(channel);};
}
root.BSDReportingLive={start};
})(window);
