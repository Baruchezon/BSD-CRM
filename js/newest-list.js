/* Connect360 list freshness: server revalidation without touching records or open cards. */
(function(root){
  'use strict';
  function reset(values){
    for (const [id, value] of Object.entries(values)){
      const field = root.document.getElementById(id);
      if (field) field.value = value;
    }
  }
  function top(){
    root.scrollTo(0, 0);
    root.requestAnimationFrame(() => root.scrollTo(0, 0));
  }
  async function allPages(makeQuery){
    const all = new Map();
    for (let offset=0;;offset+=1000){
      const {data,error} = await makeQuery().range(offset,offset+999);
      if (error) return {data:null,error};
      const page=data||[];
      for (const row of page) all.set(row.id,row);
      if (page.length<1000) return {data:Array.from(all.values()),error:null};
    }
  }
  function watch({enabled,refresh,interval=60000}){
    let running=false, last=Date.now();
    async function run(force){
      if (running || !enabled() || root.document.visibilityState !== 'visible' ||
          root.document.querySelector('#overlay.open, dialog[open]')) return;
      if (Date.now()-last < (force ? 2000 : interval)) return;
      running=true; last=Date.now();
      try { await refresh(); }
      catch (error){ console.warn('Connect360 list refresh:', error); }
      finally { running=false; }
    }
    const focus=()=>run(true);
    const page=event=>{if(event.persisted)focus();};
    const timer=root.setInterval(()=>run(false),interval);
    root.addEventListener('focus',focus);
    root.addEventListener('pageshow',page);
    root.document.addEventListener('visibilitychange',focus);
    return ()=>{
      root.clearInterval(timer);
      root.removeEventListener('focus',focus);
      root.removeEventListener('pageshow',page);
      root.document.removeEventListener('visibilitychange',focus);
    };
  }
  root.BSDNewestList={reset,top,allPages,watch};
})(typeof window==='undefined'?globalThis:window);
