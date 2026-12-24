(() => {
  'use strict';
  const names={summary:'תקציר מנהלים',rights:'זכויות ותכנון',plans:'שרטוטים ושטחים',market:'חקר שוק ועסקאות השוואה',valuation:'הערכת שווי',finance:'ניתוח כלכלי ומימון',risk:'כדאיות וסיכונים',gaps:'סתירות ומסמכים חסרים',investors:'משקיעים מתאימים',decision:'המלצה להמשך טיפול'};
  const states={collected:'האיסוף הסתיים',queued:'בתור',running:'בהפקה',waiting:'בהמתנה',done:'נשמר בדרייב',draft:'טיוטה בדרייב',missing:'חסרים נתונים',failed:'נכשל',local_draft:'טיוטה מקומית'};
  const valid=id=>/^[a-zA-Z0-9_-]{10,150}$/.test(id||'');
  const live=r=>['queued','running','waiting'].includes(r.state);
  const complete=r=>['done','draft'].includes(r.state)&&valid(r.drive_id);
  const local=r=>r?.state==='local_draft'&&r.local_available===true;
  const fmt=v=>new Date(v).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Jerusalem'});
  function el(parent,tag,text='',cls=''){
    const o=document.createElement(tag);
    if(cls)o.className=cls;
    if(text)o.textContent=text;
    if(tag==='button')o.type='button';
    if(tag==='a'){o.target='_blank';o.rel='noopener noreferrer'}
    parent.append(o);return o;
  }
  function bind({root,sb,asset,visuals,admin,edit}){
    const parent=root.querySelector('#estateFiles');
    if(!parent)return;
    const photos=document.createElement('div'),box=document.createElement('section');
    photos.className='er-photos';box.className='card er-reports';
    box.dir=photos.dir='rtl';box.lang='he';
    parent.before(photos,box);
    const bar=el(box,'div','','er-bar');
    el(bar,'h2','הפקת דוחות לנכס');
    const health=el(bar,'span','בודק חיבור לדרייב…','er-health');
    const renew=el(bar,'button','חידוש החיבור לדרייב','btn');
    renew.dataset.driveRenew="";
    renew.dataset.admin=String(admin);
    renew.hidden=true;
    let driveSelection=false;
    renew.onclick=async()=>{
      if(!admin||renew.disabled)return;
      if(driveSelection){location.assign('/drive-picker');return;}
      connectingUntil=Date.now()+30*60000;clearTimeout(timer);timer=setTimeout(update,5000);
      try{
        const r=await fetch('/api/drive/connect',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',credentials:'same-origin',redirect:'error',cache:'no-store'});
        const d=await r.json();
        if(!r.ok){note.textContent=d.error||'טרם הוגדר לקוח Google OAuth';return}
        const url=new URL(d.url);if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth')throw Error();
        location.assign(url.href);
      }catch{note.textContent='לא ניתן להתחיל הרשאת Google. יש לבדוק הגדרות השרת.'}
    };
    const il=asset.payload.market==='IL';
    const sourceList=[],collect=el(box,'details');collect.hidden=!admin||!il;
    const head=el(collect,'summary','איסוף חומרים לבחירה');
    el(collect,'p','סימון חומרים בלבד מבצע איסוף ללא הפקת דוח. החיפוש נשלח לשרת וממשיך גם לאחר סגירת הכרטיס.');
    const buttons=el(collect,'div','','er-bar'),allData=el(buttons,'button','כל החומרים','btn'),clearData=el(buttons,'button','ניקוי בחירה','btn');
    const grid=el(collect,'div');Object.assign(grid.style,{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(230px,100%),1fr))',gap:'12px',padding:'14px 0'});
    for(const title of ['תב״ע ותקנונים','תשריטים וזכויות','תיק בניין ושרטוטים','היתרים ובקשות','טופס 4 ואכלוס','בעלות והערות בתיק','עסקאות רשות המסים דרך גרסאות לעם','היטלים ומגבלות','איתור חומר ישן בדרייב']){
      const l=el(grid,'label'),input=el(l,'input');input.type='checkbox';input.onchange=()=>{requestId=null;sync()};
      Object.assign(l.style,{display:'flex',gap:'9px',alignItems:'center',fontSize:'18px'});
      Object.assign(input.style,{width:'22px',height:'22px'});el(l,'span',title);sourceList.push(input);
    }
    const checks=()=>sourceList.flatMap((x,i)=>x.checked?[i]:[]);
    function setChecks(value){requestId=null;sourceList.forEach((x,i)=>x.checked=value.includes(i));sync()}
    allData.onclick=()=>setChecks(sourceList.map((x,i)=>i));clearData.onclick=()=>setChecks([]);
    el(collect,'p','איסוף אוטומטי כפוף לזמינות המקור ולזיהוי הנכס. נתוני רשות המסים, נסח וחיובים רשמיים דורשים אימות נפרד.');
    if(asset.authority?.summary?.financeNotice)el(box,'p',asset.authority.summary.financeNotice,'er-note');
    const output=el(box,'div','','er-note');output.setAttribute('role','status');
    const tools=el(box,'div','','er-do'),toggle=el(tools,'label'),all=el(toggle,'input');
    all.type='checkbox';el(toggle,'span','כל הדוחות');
    const summary=el(tools,'small'),generate=el(tools,'button','הפקת דוחות','primary');
    tools.hidden=!admin;
    const note=el(box,'p','','er-note');note.setAttribute('role','status');
    const rows=new Map();
    const selection=()=>[...rows].filter(([,r])=>r.check.checked).map(([k])=>k);
    let connectingUntil=0;
    let active=false,submitting=false,ready=false,timer,reading=false,reload=false,requestId;
    const renewal=il&&asset.payload.type==='renewal';
    const financeReady=()=>!renewal||(window.EstateRenewal?.calculate(asset.payload).ready&&!root.querySelector('.rn-form[data-dirty=yes]')&&!asset.authorityConflict);
    const notice=el(box,'p','','er-note');
    parent.addEventListener('renewalChange',sync);
    function sync(){
      const enabled=financeReady();
      if(!enabled&&rows.has('finance'))rows.get('finance').check.checked=false;
      notice.textContent=enabled?'':'דוח אפס ממתין להשלמת טבלת ההתחדשות, לאימות המקורות ולשמירה בכרטיס.';
      const n=selection().length,busy=active||submitting||!ready;
      const available=rows.size-(enabled?0:1);all.checked=n===available;all.indeterminate=n>0&&n<available;
      const count=checks().length;
      all.disabled=busy;generate.disabled=busy||!(n+count);
      head.textContent='איסוף חומרים לבחירה · '+count+' נבחרו';
      for(const input of [...sourceList,allData,clearData])input.disabled=busy;
      parent.dispatchEvent(new CustomEvent('collectionReady',{detail:{admin,busy,checks:checks(),reports:n}}));
      for(const [key,r] of rows)r.check.disabled=busy||key==='finance'&&!enabled;
      summary.textContent=n+' מתוך '+rows.size+' נבחרו';
      generate.textContent=submitting?'שומר בקשה…':active?'הפקה בתור':count&&!n?'איסוף בלבד ללא דוח':n?'הפקת דוחות ('+n+')':'הפקת דוחות';
    }
    for(const [k,name] of Object.entries(names)){
      if(!admin&&k==='investors')continue;
      const row=el(box,'div','','er-line'),title=el(row,'label'),check=el(title,'input');
      check.type='checkbox';check.hidden=!admin;check.onchange=()=>{requestId=null;sync()};
      el(title,'span',k==='finance'&&il?(renewal?'דוח אפס להתחדשות עירונית':'דוח אפס או ניתוח מימון'):name);
      rows.set(k,{check,status:el(row,'div','טוען…','er-status'),links:el(row,'div','','er-links'),reason:el(row,'small','','er-reason')});
    }
    all.onchange=()=>{requestId=null;for(const r of rows.values())r.check.checked=all.checked;sync()};
    sync();
    const bottom=el(box,'div','','er-bar'),history=el(box,'details'),oldTitle=el(history,'summary'),old=el(history,'div');
    const refresh=el(bottom,'button','רענון מצב','btn'),folderLink=el(bottom,'a','תיקיית הדוחות בדרייב');
    folderLink.hidden=true;refresh.onclick=()=>update();
    const urls=[];
    const cleanup=new MutationObserver(()=>{
      if(!box.isConnected){clearTimeout(timer);urls.forEach(u=>URL.revokeObjectURL(u));cleanup.disconnect()}
    });
    cleanup.observe(root,{childList:true,subtree:true});
    async function media(id){
      if(!valid(id))throw Error();
      const res=await fetch('/api/estate/'+encodeURIComponent(asset.id)+'/media/'+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});
      if(!res.ok||!box.isConnected)throw Error();
      return res.blob();
    }
    function links(target,r){
      if(local(r)){
        const url='/api/estate/'+encodeURIComponent(asset.id)+'/reports/'+encodeURIComponent(r.id);
        const view=el(target,'a','צפייה בטיוטה');view.href=url;
        const print=el(target,'button','הדפסה / שמירת PDF');print.onclick=()=>window.open(url,'_blank','noopener,noreferrer');
        el(target,'small','להדפסה או שמירת PDF השתמש בתפריט ההדפסה בדפדפן. טרם נשמר בדרייב.');
        return;
      }
      const id=r.drive_id,url='https://drive.google.com/file/d/'+id+'/view';
      const view=el(target,'a','צפייה');view.href=url;
      view.onclick=async e=>{
        if(e.metaKey||e.ctrlKey||e.shiftKey)return;
        const tab=window.open('about:blank','_blank');
        if(!tab)return;
        e.preventDefault();tab.opener=null;tab.document.body.dir='rtl';tab.document.body.textContent='טוען את הקובץ מדרייב…';
        try{
          const b=await media(id);if(b.type!=='application/pdf')throw Error();
          const u=URL.createObjectURL(b);tab.location.replace(u);setTimeout(()=>URL.revokeObjectURL(u),240000);
        }catch{if(!tab.closed)tab.location.replace(url)}
      };
      const print=el(target,'button','הדפסה');
      print.onclick=async()=>{
        const w=window.open('about:blank','_blank');
        if(!w){note.textContent='יש לאפשר פתיחת חלון או לבחור הדפסה מתוך הצפייה בדרייב';return}
        w.opener=null;w.document.body.dir='rtl';w.document.body.textContent='טוען PDF מגוגל דרייב…';
        try{
          const b=await media(id);
          if(b.type!=='application/pdf'||w.closed)throw Error();
          const pdf=URL.createObjectURL(b);
          const frame=el(w.document.body,'iframe');
          w.document.body.firstChild.remove();
          frame.style='border:0;position:fixed;inset:0;width:100%;height:100%';
          frame.onload=()=>{try{frame.contentWindow.focus();frame.contentWindow.print()}catch{w.location.replace(url)}};
          frame.src=pdf;setTimeout(()=>URL.revokeObjectURL(pdf),180000);
        }catch{if(!w.closed)w.location.replace(url);note.textContent='אפשר להדפיס דרך סמל המדפסת בתצוגת דרייב'}
      };
      const save=el(target,'a','הורדת PDF');save.href='https://drive.google.com/uc?export=download&id='+id;
      save.onclick=async e=>{
        e.preventDefault();
        try{
          const b=await media(id);if(b.type!=='application/pdf')throw Error();
          const u=URL.createObjectURL(b),a=document.createElement('a');
          a.href=u;a.download=names[r.report]+' · '+(asset.payload.street&&asset.payload.house?[asset.payload.street,asset.payload.house,asset.payload.city].filter(Boolean).join(' '):asset.title)+(r.state==='draft'?' · טיוטה':'')+' · BSD.pdf';a.click();
          setTimeout(()=>URL.revokeObjectURL(u),60000);
        }catch{if(box.isConnected)location.assign(save.href)}
      };
    }
    let photoKey='',loading=false;
    async function gallery(f,connected){
      const sources=(f?.inventory||[]).filter(x=>x.section===4&&valid(x.id)&&/\.(jpe?g|png|webp|avif)$/i.test(x.name)).slice(0,3);
      if(!box.isConnected)return;
      const key=JSON.stringify([!!connected,sources.map(x=>[x.id,x.modified]),f?.sections?.[4]]);
      if(photoKey===key)return;
      if(loading){setTimeout(()=>{if(box.isConnected)gallery(f,connected).catch(()=>{})},500);return}
      loading=true;photoKey=key;
      try{
        const p=asset.payload,items=[],photo=/^data:image\/(?:jpeg|webp|png|avif);base64,[a-zA-Z0-9+/=]+$/;
        const add=async(src,title)=>{
          if(items.length>=3||!src||items.some(x=>x.src===src))return;
          const img=new Image();img.src=src;
          try{await img.decode();items.push({src,img,title})}catch{}
        };
        const local=async()=>{
          if(photo.test(p.photo))await add(p.photo,p.credit||'תמונת הנכס');
          if(photo.test(p.secondPhoto))await add(p.secondPhoto,p.secondCredit||'תמונה נוספת');
          for(const v of visuals.filter(x=>['photo','satellite','render'].includes(x.category)).slice(0,3)){
            if(items.length>=3)break;
            const {data}=await sb.from('estate_visuals').select('image').eq('asset_id',asset.id).eq('id',v.id).single();
            if(photo.test(data?.image))await add(data.image,v.title);
          }
        };
        function show(){
          if(!box.isConnected)return;
          photos.replaceChildren();
          for(const {img,title} of items){
            const fig=el(photos,'figure');fig.append(img);img.alt=title;img.tabIndex=0;img.setAttribute('role','button');
            el(fig,'figcaption',title.split('https://')[0].replace(/ · $/,''));
            img.onclick=()=>{
              const dialog=el(root,'dialog','','er-zoom');
              el(dialog,'button','סגירה ×','btn').onclick=()=>dialog.close();
              dialog.append(img.cloneNode());dialog.onclose=()=>dialog.remove();dialog.showModal();
            };
            img.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();img.click()}};
          }
          if(items.length<2){
            const hint=el(photos,'small',items.length?'חסרה תמונה נוספת של הנכס':'אין עדיין תמונות זמינות של הנכס');
            if(valid(f?.sections?.[4]))el(hint,'a','הוספת תמונות בדרייב').href='https://drive.google.com/drive/folders/'+f.sections[4];
          }
        }
        await local();show();
        if(connected&&sources.length){
          const fallback=items.splice(0);
          for(const x of sources){
            try{
              const blob=await media(x.id);if(!box.isConnected)return;
              if(!/^image\/(jpeg|png|webp|avif)$/.test(blob.type))continue;
              const u=URL.createObjectURL(blob);urls.push(u);await add(u,x.name.replace(/\.[^.]+$/,''));
            }catch{photoKey=''}
          }
          for(const x of fallback)if(items.length<3&&!items.some(i=>i.title.includes('אופק')&&x.title.includes('אופק')||i.title.includes('לוויין')&&x.title.includes('לוויין')))items.push(x);
          show();
        }
      }finally{loading=false}
    }
    function paint(data,f,h){
      const fresh=h?.checked_at&&Date.now()-Date.parse(h.checked_at)<180000;
      const connected=fresh&&h.status==='DRIVE_CONNECTED';
      const ok=connected&&(!edit||!!f?.folder&&!f?.issue&&!!f.last_scan);
      if(connected&&ok)connectingUntil=0;
      if(edit)parent.dispatchEvent(new CustomEvent('driveSnapshot',{detail:{f,h,connected}}));
      health.textContent=!fresh?'מצב החיבור לא אומת':h.status==='DRIVE_AUTH_REQUIRED'?'נדרשת הרשאת Google נפרדת':h.status==='DRIVE_SELECTION_REQUIRED'?'יש לבחור את תיקיית העסקאות ב Google':!connected?'דרייב אינו זמין':ok?'תיקיית העסקאות מורשית · '+fmt(h.checked_at):'תיקיית העסקאות מורשית · יש לבדוק את הסנכרון';
      health.classList.toggle('bad',!ok);
      driveSelection=['DRIVE_CONNECTED','DRIVE_SELECTION_REQUIRED'].includes(h?.status);
      renew.textContent=driveSelection?'בחירת קבצים מורשים':'חיבור Google Drive';
      renew.hidden=!(admin&&(driveSelection||h?.status==='DRIVE_AUTH_REQUIRED'||h?.status==='DRIVE_UNAVAILABLE'));
      if(valid(f?.sections?.[5])){folderLink.href='https://drive.google.com/drive/folders/'+f.sections[5];folderLink.hidden=false}
      gallery(f,connected).catch(()=>{});
      const pending=data.find(live);
      active=!!pending;
      const batch=data.filter(x=>x.batch===(pending||data[0])?.batch);
      const coverage=data.find(r=>r.collection_result)?.collection_result;
      output.replaceChildren();
      if(coverage?.notes?.length&&coverage.revision===asset.rev){
        el(output,'strong','תוצאות האיסוף · '+fmt(coverage.at));
        for(const line of coverage.notes)el(output,'div',line);
        if(coverage.registers&&window.EstateRegisterView){
          const detail=el(output,'details');el(detail,'summary','פירוט מקורות ותוצאות האיסוף');
          window.EstateRegisterView(detail,coverage.registers,true);
        }
        if(coverage.sales?.length){
          const detail=el(output,'details');el(detail,'summary','עסקאות לבדיקת התאמה בגובמאפ · ללא אימות מרשות המסים');
          for(const v of coverage.sales)el(detail,'p',[v.address,fmt(v.date),v.area+' מ״ר',Number(v.amount).toLocaleString('he-IL')+' ₪','מזהה '+v.id].join(' · '));
        }
      }
      const gather=batch.length===1&&batch[0].report==='materials';
      const statusPlan=root.querySelector('#intakeStatus');
      if(statusPlan&&gather){
        statusPlan.textContent='איסוף מסמכים בלבד · '+states[batch[0].state]+' · '+(batch[0].reason||'תב״ע ותיק בניין מחייבים אימות');
        if(coverage?.revision===asset.rev&&batch[0].state==='collected')for(const text of (coverage.notes||[]).slice(0,3))el(statusPlan,'div',text);
      }
      const finished=batch.filter(x=>!live(x)).length;
      note.textContent=gather?('איסוף חומרים בלבד · '+states[batch[0].state]+' · '+(batch[0].reason||'ללא הפקת דוח')):(batch.length?'בקשה אחרונה · נשמרו בדרייב '+batch.filter(complete).length+' · טיוטות מקומיות '+batch.filter(local).length+' · הסתיימו '+finished+' בקשות. ':'')+
        (active?(!connected?'הבקשה שמורה ותמשיך עם חידוש החיבור.':'אפשר לסגור את הכרטיס. התור ימשיך ברקע.'):admin?'עד חיבור דרייב עצמאי, הפקת דוח יוצרת טיוטה מקומית בלבד. הפקה חוזרת שומרת גרסה נוספת.':'הפקת דוחות זמינה למנהל.');
      const older=[];old.replaceChildren();
      for(const [k,r] of rows){
        const list=data.filter(x=>x.report===k),last=list[0],pdf=list.find(x=>complete(x)||local(x));
        r.status.dataset.status=last?.state||'';
        r.status.textContent=last?(live(last)&&!connected?'ממתין לדרייב':states[last.state]):'טרם הופק';
        if(last)el(r.status,'small',fmt(last.updated_at));
        r.reason.textContent=last?.reason||'';r.reason.hidden=!last?.reason;
        r.links.replaceChildren();
        if(pdf&&k==='finance'&&asset.authority?.summary?.financeNotice&&Date.parse(pdf.created_at)<Date.parse(asset.authority.checked_at))el(r.links,'small','טיוטה קודמת עם הנחות לדוגמה');
        if(pdf){
          if(pdf!==last)el(r.links,'small','גרסה קודמת · '+fmt(pdf.updated_at));
          links(r.links,pdf);
        }
        older.push(...list.filter(x=>(complete(x)||local(x))&&x!==pdf));
      }
      history.hidden=!older.length;oldTitle.textContent='גרסאות קודמות ('+older.length+')';
      for(const r of older){
        const wrap=el(old,'div','','er-hist er-bar');
        el(wrap,'span',names[r.report]+' · '+states[r.state]+' · '+fmt(r.updated_at));
        links(el(wrap,'div','','er-links'),r);
      }
      ready=true;sync();
    }
    async function update(){
      if(!box.isConnected)return;
      if(reading){reload=true;return}
      reading=true;clearTimeout(timer);refresh.disabled=true;
      try{
        const jobs=[];
        for(let start=0;;start+=200){
          const r=await sb.from('estate_report_jobs').select('id,batch,seq,report,state,reason,drive_id,updated_at,created_at,collection_result,local_available,asset_rev').eq('asset_id',asset.id).order('created_at',{ascending:false}).order('seq').range(start,start+199);
          if(r.error)throw r.error;
          jobs.push(...r.data);
          if(r.data.length<200)break;
        }
        const [files,h]=await Promise.all([edit?sb.from('estate_deal_files').select('asset_id,folder,sections,inventory,issue,last_scan,archive_status').eq('asset_id',asset.id).maybeSingle():{},sb.from('estate_report_health').select('status,checked_at').maybeSingle()]);
        if(box.isConnected)paint(jobs,files.data,h.data);
      }catch{
        ready=false;sync();health.textContent='מצב לא זמין';note.textContent='לא ניתן לאמת את מצב הדוחות. מנסה שוב אוטומטית.';
      }finally{
        reading=false;refresh.disabled=false;
        if(box.isConnected)timer=setTimeout(update,reload?100:active||Date.now()<connectingUntil?5000:30000);reload=false;
      }
    }
    parent.addEventListener('mxRefresh',update);
    parent.addEventListener('estatePicks',e=>{if(admin&&il&&!active&&!submitting)setChecks(e.detail.checks)});
    parent.addEventListener('collectEstate',e=>{
      if(!admin||!il||active||submitting||!ready)return;
      if(!e.detail.checks.length&&!selection().length){collect.open=true;collect.scrollIntoView({block:'center'});return}
      setChecks(e.detail.checks);tools.scrollIntoView({block:'center'});generate.click();
    });
    generate.onclick=async()=>{
      if(!admin||!ready||submitting||active||!(selection().length+checks().length))return;
      if(checks().length){note.textContent='איסוף מסמכים ממתין להרשאת Google Drive עצמאית. אפשר לבטל את סימון האיסוף ולהפיק טיוטות מהנתונים השמורים.';return;}
      submitting=true;sync();requestId||=crypto.randomUUID();
      try{
        const args={deal:asset.id,picked:selection(),request_id:requestId};
        const r=checks().length?await sb.rpc('queue_estate_package',{...args,revision:asset.rev,checks:checks()}):await sb.rpc('queue_estate_reports',args);
        if(r.error||r.data!==requestId)throw Error();
        requestId=null;for(const x of sourceList)x.checked=false;for(const x of rows.values())x.check.checked=false;
        ready=false;await update();
      }catch{
        note.textContent='קליטת הבקשה לא אומתה. יש לרענן מצב לפני ניסיון נוסף.';
      }finally{submitting=false;sync()}
    };
    gallery(null,false).catch(()=>{});update();
  }
  window.EstateReports={bind};
})();


