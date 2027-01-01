/* Connect360: compact, responsive navigation. Existing controls are moved, never cloned. */
(function () {
  'use strict';
  const quickLinks = [
    ['businesses.html', 'עסקים'], ['leads.html', 'קונים'],
    ['leads-hub.html', 'לידים'], ['followup-center.html', 'מרכז המעקב']
  ];
  const secondaryLinks = [['matches-workspace.html', 'התאמות'], ['control-center.html', 'מרכז בקרה ודוחות'], ['payments.html', 'תשלומים']];
  const currentPath = location.pathname.split('/').pop() || 'app.html';
  let profile = null, state = null;
  const page = (a) => { try { return new URL(a.getAttribute('href'), location.href).pathname.split('/').pop(); } catch (_) { return ''; } };
  const css = `
.c360-nav-ready{padding:8px 14px!important;gap:10px!important;align-items:center!important;flex-wrap:wrap!important;overflow:visible!important;position:relative}
.c360-nav-ready > a:has(>.brand){order:0;flex:0 0 auto}.c360-nav-ready>.c360-navhead{order:1}.c360-nav-ready>#headerUserInfo{order:2;margin:0!important;font-size:.9rem!important;padding:5px 9px!important;max-width:100%;overflow-wrap:anywhere;white-space:normal!important;text-shadow:none!important}
.c360-nav-ready .brand::before{width:clamp(212px,19vw,254px)!important;height:auto!important;aspect-ratio:2076/410}
.c360-navhead,.c360-extra-bar{direction:rtl;font-family:Arial,Heebo,sans-serif;box-sizing:border-box;color:#f4f5f7;min-width:0}
.c360-navhead{display:flex;flex:1 1 640px;gap:7px;align-items:stretch;flex-wrap:wrap}
.c360-quick,.c360-secondary{display:flex;align-items:stretch;gap:6px;min-width:0;flex-wrap:nowrap}
.c360-quick{flex:1 1 435px}.c360-secondary{flex:1 1 255px;justify-content:flex-start}
.c360-navhead a,.c360-navhead button{box-sizing:border-box;min-width:0;margin:0!important;min-height:40px;display:inline-flex;align-items:center;justify-content:center;text-align:center;line-height:1.25;white-space:normal!important;text-decoration:none!important;font:700 14px/1.25 Arial,Heebo,sans-serif!important;padding:7px 10px!important;border-radius:8px!important;border:1px solid #8190a8!important;background:#f5f1e8!important;color:#14213b!important;box-shadow:0 2px 4px #0003!important;cursor:pointer;touch-action:manipulation}
.c360-quick>a{flex:1 1 0;min-width:0}.c360-navhead a[aria-current="page"]{background:#e6c461!important;border-color:#e6c461!important;color:#111d30!important}
.c360-secondary>a{flex:1 1 auto;background:#203958!important;border-color:#617794!important;color:#fff!important;font-size:13px!important}
.c360-navhead .c360-open-menu{flex:0 0 auto;gap:7px;background:#152645!important;border-color:#d7b55d!important;color:#ffe18d!important;padding:7px 12px!important}
.c360-navhead .c360-open-menu span{font-size:19px;line-height:1}
.c360-navhead a:focus-visible,.c360-navhead button:focus-visible,.c360-drawer a:focus-visible,.c360-drawer button:focus-visible{outline:3px solid #ffe18d!important;outline-offset:2px}
.c360-navhead [hidden],.c360-drawer [hidden],.c360-drawer[hidden],.c360-backdrop[hidden]{display:none!important}
.c360-backdrop{position:fixed;inset:0;background:rgba(2,8,20,.55);z-index:980}
.c360-drawer{position:fixed!important;top:0!important;bottom:0!important;right:0!important;left:auto!important;width:min(340px,92vw);max-width:100%;background:#142644!important;color:white!important;z-index:981!important;overflow-y:auto!important;overscroll-behavior:contain;box-shadow:-10px 0 35px #0005;border-left:1px solid #d5b66b;padding:16px 14px calc(20px + env(safe-area-inset-bottom));box-sizing:border-box;font-family:Arial,Heebo,sans-serif;direction:rtl;text-align:right}
.c360-drawer-title{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid #62748d;font-size:18px;font-weight:bold;color:#f4d478}
.c360-drawer-title button{background:transparent!important;color:white!important;border:1px solid #8495ad!important;border-radius:8px!important;width:44px;height:44px;font-size:25px!important;cursor:pointer;padding:0!important;display:flex;align-items:center;justify-content:center}
.c360-drawer .nav-rows,.c360-drawer .nav-row-wrap,.c360-drawer .nav{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:7px!important;overflow:visible!important;white-space:normal!important;width:100%!important;min-width:0!important;flex:0 0 auto!important;margin:0!important}
.c360-drawer .nav-scroll-btn{display:none!important}
.c360-drawer .nav>a,.c360-drawer .nav>button,.c360-drawer .nav>div>button{min-height:44px;height:auto!important;width:100%!important;text-align:right!important;justify-content:flex-start!important;white-space:normal!important;font:700 15px/1.3 Arial,Heebo,sans-serif!important;padding:10px 12px!important;color:#fff!important;border-radius:8px!important;background:#203756!important;border:1px solid #496583!important;box-shadow:none!important;text-decoration:none!important;cursor:pointer;margin:0!important;position:relative;box-sizing:border-box}
.c360-drawer .nav>a:hover,.c360-drawer .nav>button:hover,.c360-drawer .nav>div>button:hover{background:#304c70!important}
.c360-drawer .nav>a[aria-current="page"]{background:#e6c461!important;color:#111d30!important}
.c360-drawer .nav>div{width:100%;min-width:0}
.c360-drawer .bsd-forms-menu{position:static!important;left:auto!important;right:auto!important;top:auto!important;max-height:none!important;min-width:0!important;width:100%!important;overflow:visible!important;margin:4px 0!important;box-shadow:none!important}
.c360-drawer .bsd-forms-menu a{min-height:44px;white-space:normal!important;line-height:1.35;box-sizing:border-box}
.c360-extra-bar{background:#142644;padding:8px 14px;border-bottom:2px solid #c9a24b}.c360-extra-bar>.c360-navhead{max-width:1200px;margin:auto}
@media(max-width:1150px){.c360-nav-ready>.c360-navhead{order:3;flex:0 0 100%}.c360-nav-ready .brand::before{width:clamp(220px,32vw,270px)!important}.c360-nav-ready>#headerUserInfo{margin-inline-start:auto!important}.c360-navhead{flex-wrap:wrap}}
@media(max-width:600px){.c360-nav-ready,.c360-extra-bar{padding:7px 8px!important;gap:7px!important}.c360-nav-ready > a:has(>.brand){flex:1 0 100%;display:flex;justify-content:center}.c360-nav-ready .brand::before{width:min(300px,calc(100vw - 24px))!important;height:auto!important}.c360-nav-ready>#headerUserInfo{font-size:.75rem!important;max-width:100%;margin-inline:auto!important}.c360-navhead{gap:6px}.c360-quick,.c360-secondary{flex:0 0 100%;gap:5px}.c360-navhead a,.c360-navhead button{font-size:13px!important;min-height:44px;padding:5px 4px!important}.c360-secondary>a{font-size:12px!important}.c360-open-menu{font-size:12px!important;padding:5px 8px!important}.c360-drawer{width:min(340px,94vw)}}
.c360-navhead a.c360-wa{position:relative;min-width:44px;background:#096347!important;color:white!important;border-color:#83d8bc!important}
.c360-navhead a.c360-wa[hidden],.c360-wa b:empty{display:none!important}
.c360-wa b{position:absolute;top:-6px;left:-5px;min-width:20px;line-height:20px;border-radius:14px;background:#b80f28;color:#fff;font-size:13px}
.c360-wa b.wa-late{right:-5px;left:auto;color:#271602;background:#ffbe39}
.c360-navhead a.c360-estate{flex:0 1 auto;background:#044030!important;color:#ffe19a!important;border-color:#bfa064!important;gap:7px;white-space:nowrap!important}
.c360-estate:before{content:"";display:inline-block;background:center/cover url(assets/estate-round.webp);border-radius:50%;width:27px;height:27px}
@media(max-width:850px){.c360-navhead a.c360-estate{flex:1 1 100%}}

/* Put All Menus first in both keyboard and RTL visual order. */
@media(max-width:600px){
  .c360-navhead{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:minmax(44px,auto);gap:5px}
  .c360-navhead .c360-quick,.c360-navhead .c360-secondary{display:contents}
  .c360-navhead a,.c360-navhead button{width:100%;min-width:0}
  .c360-navhead .c360-open-menu{grid-column:1;gap:4px;white-space:normal!important;padding:5px 4px!important;font-size:12px!important}
  .c360-navhead .c360-open-menu span{font-size:16px}
  .c360-navhead a.c360-estate{grid-column:1/-1}
}
@media print{.c360-extra-bar,.c360-navhead,.c360-drawer,.c360-backdrop{display:none!important}}
`;
  function make(tag, className, text) {
    const el = document.createElement(tag); if (className) el.className = className; if (text) el.textContent = text; return el;
  }
  function makeLink(href, label) { const a = make('a', '', label); a.href = href; return a; }
  function waBadge(allowed){
    if(!state.wa)return;
    const {wa,unread,late}=state;
    const on=allowed&&window.BSD_CONFIG?.WHATSAPP_API_UI===true;
    wa.hidden=!on;
    if(!on){
      clearInterval(state.waTimer);state.waTimer=null;
      unread.textContent=late.textContent='';return;
    }
    if(state.waTimer)return;
    async function update(){
      if(wa.hidden||document.hidden||!window.supabaseClient)return;
      try{
        const sb=window.supabaseClient;
        const [replies,pending]=await Promise.all([
          sb.from('whatsapp_conversation_list').select('unread_count').gt('unread_count',0),
          sb.from('whatsapp_messages').select('id',{count:'exact',head:true}).eq('direction','outbound').eq('is_test',false)
            .in('status',['sending','accepted','sent','uncertain']).lte('created_at',new Date(Date.now()-120000).toISOString())
        ]);
        if(wa.hidden)return;
        const total=(replies.data||[]).reduce((s,c)=>s+Number(c.unread_count||0),0);
        unread.textContent=replies.error?'?':total?String(total):'';
        late.textContent=pending.count?'!':'';
        const notice=document.getElementById('waWaiting');
        if(notice){
          notice.hidden=!pending.count;
          notice.textContent='הודעות שחלפו שתי דקות ועדיין אין להן אישור מסירה ('+pending.count+'). לחצו למעקב מסירה';
        }
        wa.title='וואטסאפ 077 · '+(replies.error?'לא ניתן לעדכן את מספר התשובות':total+' הודעות שלא נקראו')+
          (pending.count?' · '+pending.count+' ללא אישור מסירה מעל שתי דקות':'');
        wa.setAttribute('aria-label',wa.title);
      }catch{unread.textContent='?'}
    }
    if(!state.waListening){
      window.addEventListener('wa077read',update);
      document.addEventListener('visibilitychange',update);state.waListening=true;
    }
    update();state.waTimer=setInterval(update,30000);
  }
  // Transfer only the authenticated Connect360 session to the exact MATRIX origin.
  // MATRIX independently verifies administrator permission and the linked owner.
  async function openMatrixAuthenticated(event) {
    if (profile?.status !== 'active' || profile.role !== 'admin') return;
    event.preventDefault();
    const button=state?.estate;
    if (!button || button.getAttribute('aria-busy')==='true') return;
    button.setAttribute('aria-busy','true');
    try {
      if (location.origin!=='https://baruchezon.github.io') throw Error('מקור הכניסה אינו מורשה');
      const base='https://matrix-bsd.onrender.com';
      const {data,error}=await window.supabaseClient.auth.getSession();
      const session=data?.session;
      if (error || !session?.access_token) throw Error('נדרשת התחברות לקונקט 360');
      const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
      const verifier=encode(crypto.getRandomValues(new Uint8Array(32)));
      const challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
      const response=await fetch(base+'/api/sso/challenge',{method:'POST',mode:'cors',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({challenge,access_token:session.access_token}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(75000)});
      if (!response.ok) throw Error('הכניסה האוטומטית למטריקס לא אומתה. החיבור נשאר מוגן');
      const ticket=(await response.json()).ticket;
      if (!/^[a-zA-Z0-9_-]{43}$/.test(ticket)) throw Error('כרטיס כניסה לא תקין');
      const form=document.createElement('form');
      form.method='POST';form.action=base+'/api/sso/exchange';
      for (const [name,value] of Object.entries({ticket,verifier})) {
        const field=document.createElement('input');field.type='hidden';field.name=name;field.value=value;form.append(field);
      }
      document.body.append(form);form.submit();
    } catch (e) {
      button.removeAttribute('aria-busy');
      alert(e.message==='נדרשת התחברות לקונקט 360'?e.message:'הכניסה האוטומטית למטריקס לא אומתה. נסו שוב בעוד רגע.');
    }
  }
  function permissions() {
    if (!state) return;
    const active = profile && profile.status === 'active';
    const estate = state.estate;
    if (estate) {
      const lang = window.BSDI18N?.lang;
      estate.textContent = lang === 'en' ? 'BSD Real Estate' : lang === 'el' ? 'BSD Ακίνητα' : 'BSD נדל״ן';
      // MATRIX is independent. Admins use the current protected production app; preserve legacy access for other roles until migrated.
      estate.href = active && profile.role === 'admin' ? 'https://matrix-bsd.onrender.com/original/real-estate.html' : 'real-estate.html';
      estate.referrerPolicy = 'no-referrer';
      const id = active && profile.id;
      estate.hidden = !active || (profile.role !== 'admin' && state.estateAllowed !== id);
      if (id && profile.role !== 'admin' && state.estateChecked !== id && window.supabaseClient?.rpc) {
        state.estateChecked = id;
        Promise.resolve(window.supabaseClient.rpc('estate_access')).then(({data,error}) => {
          if (!error && profile?.id === id && ['read','edit','admin'].includes(data)) {
            state.estateAllowed = id;
            estate.hidden = profile.status !== 'active';
          }
        }).catch(()=>{});
      }
    }
    waBadge(active && profile.role!=='viewer');
    for (const a of state.gated) {
      a.hidden = !(active && (a.dataset.c360Role === 'admin' ? profile.role === 'admin' : ['admin','manager'].includes(profile.role)));
    }
  }
  function init() {
    if (state) return;
    const legacy = document.querySelector('.bsd-header .nav-rows');
    const special = ['control-center.html','followup-center.html','smart-reports.html'].includes(currentPath);
    if (!legacy && !special) return;
    const host = legacy ? legacy.closest('.bsd-header') : document.querySelector('header');
    if (!host) return;
    const style = make('style'); style.id = 'connect360-nav-style'; style.textContent = css; document.head.appendChild(style);
    const top = make('nav', 'c360-navhead'); top.setAttribute('aria-label', 'גישה מהירה');
    const quick = make('div','c360-quick'); const secondary = make('div','c360-secondary');
    const open = make('button','c360-open-menu'); open.type='button'; open.setAttribute('aria-expanded','false'); open.setAttribute('aria-controls','c360-drawer');
    const burger = make('span','','☰'); burger.setAttribute('aria-hidden','true'); open.append(burger, document.createTextNode('כל התפריטים'));
    top.append(quick, secondary); quick.append(open);
    const backdrop = make('div','c360-backdrop'); backdrop.hidden=true;
    const drawer = make('aside','c360-drawer'); drawer.id='c360-drawer'; drawer.hidden=true; drawer.setAttribute('role','dialog'); drawer.setAttribute('aria-modal','true'); drawer.setAttribute('aria-label','כל התפריטים');
    const title = make('div','c360-drawer-title','כל התפריטים');
    const close = make('button','','×'); close.type='button'; close.setAttribute('aria-label','סגור תפריט'); title.append(close); drawer.append(title);
    const rows = legacy || make('div','nav-rows');
    let navs = Array.from(rows.querySelectorAll('.nav')); if (!navs.length) { const nav=make('div','nav'); rows.append(nav); navs=[nav]; }
    if (!legacy && currentPath==='control-center.html') {
      const old = host.querySelector('nav'); if (old) { for (const a of Array.from(old.querySelectorAll('a'))) navs[0].append(a); old.hidden=true; }
    }
    // Only original top-level navigation links are eligible, never links inside settings/tools.
    const original = navs.flatMap(n=>Array.from(n.children)).filter(n=>n.tagName==='A');
    const wa=makeLink('whatsapp-inbox.html?view=received','077');
    wa.className='c360-wa';wa.hidden=true;
    const unread=make('b','wa-unread',''),late=make('b','wa-late','');
    wa.append(unread,late);secondary.append(wa);
    const estate=makeLink('real-estate.html','BSD נדל״ן');
    estate.hidden=true; estate.className='c360-estate'; estate.setAttribute('data-no-i18n','');
    top.append(estate);
    state={gated:[],wa,unread,late,estate};
    estate.addEventListener('click',openMatrixAuthenticated);
    document.addEventListener('bsd:language-changed', permissions);
    const find = p => original.find(a=>page(a)===p && !a.getAttribute('href').startsWith('javascript:'));
    for (const [path,label] of [...quickLinks,...secondaryLinks]) {
      let a=find(path); if (!a) { a=makeLink(path,label); if (path==='followup-center.html'||path==='control-center.html'||path==='payments.html') { a.dataset.c360Role=path==='followup-center.html'?'admin':'staff'; a.hidden=true; state.gated.push(a); } }
      a.title=a.textContent.trim()||label;
      if (path!=='control-center.html') a.textContent=label;
      if (path===currentPath) a.setAttribute('aria-current','page');
      (quickLinks.some(x=>x[0]===path)?quick:secondary).append(a);
    }
    // Add missing destinations only to specialized headers that previously had no shared nav.
    if (!legacy) {
      for (const [p,label] of [['app.html','לוח בקרה'],['tasks.html','משימות'],['messages.html','הודעות'],['brokers.html','מתווכים / סוכנים'],['smart-reports.html','דוחות חכמים'],['commission-simulator.html','סימולטור עמלות']]) {
        if (!find(p)) navs[0].append(makeLink(p,label));
      }
    }
    for (const a of rows.querySelectorAll('.nav > a')) if (page(a)===currentPath) a.setAttribute('aria-current','page');
    if (legacy) { host.classList.add('c360-nav-ready'); host.insertBefore(top,legacy); drawer.append(rows); host.append(backdrop,drawer); }
    else { const bar=make('div','c360-extra-bar'); bar.append(top); host.after(bar); drawer.append(rows); document.body.append(backdrop,drawer); }
    function setOpen(value, restore=true) {
      drawer.hidden=!value; backdrop.hidden=!value; open.setAttribute('aria-expanded',String(value));
      if (value) { close.focus(); }
      else { document.querySelectorAll('.c360-drawer .bsd-forms-menu').forEach(m=>m.style.display='none'); if(restore) open.focus(); }
    }
    open.addEventListener('click',()=>setOpen(drawer.hidden)); close.addEventListener('click',()=>setOpen(false)); backdrop.addEventListener('click',()=>setOpen(false));
    drawer.addEventListener('click',e=>{ const a=e.target.closest('a'); const b=e.target.closest('button'); if(a||(b&&b!==close&&!b.parentElement.querySelector('.bsd-forms-menu'))) setOpen(false,false); });
    document.addEventListener('keydown',e=>{
      if(drawer.hidden) return;
      if(e.key==='Escape'){e.preventDefault();setOpen(false);return;}
      if(e.key==='Tab'){const focusable=Array.from(drawer.querySelectorAll('a[href],button:not([disabled])')).filter(x=>x.getClientRects().length);const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}
    });
    permissions();
  }
  window.BSDNavigation={setProfile(p){profile=p;permissions();},init};
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
